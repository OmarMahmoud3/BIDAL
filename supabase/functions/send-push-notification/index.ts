import { createClient } from 'npm:@supabase/supabase-js@2';

type DispatchEvent = 'message' | 'transaction' | 'listing_status';

interface DispatchRequest {
  event?: DispatchEvent;
  entityId?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function isAllowedByPreferences(
  type: string,
  prefs: {
    push_enabled: boolean;
    new_message_enabled: boolean;
    listing_updates_enabled: boolean;
    listing_status_enabled: boolean;
    admin_notices_enabled: boolean;
  } | null
): boolean {
  if (!prefs) return true;
  if (!prefs.push_enabled) return false;
  switch (type) {
    case 'new_message':
      return prefs.new_message_enabled;
    case 'listing_update':
      return prefs.listing_updates_enabled;
    case 'listing_status_change':
      return prefs.listing_status_enabled;
    case 'admin_notice':
      return prefs.admin_notices_enabled;
    default:
      return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: corsHeaders,
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'Server configuration error' }),
      { status: 500, headers: corsHeaders }
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  let body: DispatchRequest;
  try {
    body = (await req.json()) as DispatchRequest;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const { event, entityId } = body;
  if (
    !event ||
    !['message', 'transaction', 'listing_status'].includes(event) ||
    !entityId ||
    !UUID_REGEX.test(entityId)
  ) {
    return new Response(JSON.stringify({ error: 'Invalid request parameters' }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // Verify caller actually owns or participates in the source entity
  let authorized = false;
  if (event === 'message') {
    const { data: msg } = await adminClient
      .from('messages')
      .select('sender_id')
      .eq('id', entityId)
      .maybeSingle();
    authorized = msg?.sender_id === user.id;
  } else if (event === 'transaction') {
    const { data: tx } = await adminClient
      .from('transactions')
      .select('seller_id, buyer_id')
      .eq('id', entityId)
      .maybeSingle();
    authorized = tx?.seller_id === user.id || tx?.buyer_id === user.id;
  } else if (event === 'listing_status') {
    const { data: listing } = await adminClient
      .from('listings')
      .select('owner_id')
      .eq('id', entityId)
      .maybeSingle();
    authorized = listing?.owner_id === user.id;
  }

  if (!authorized) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: corsHeaders,
    });
  }

  // Fetch only server-generated pending notifications for this verified entity
  const { data: pendingList, error: notifError } = await adminClient
    .from('notifications')
    .select('id, recipient_id, type, title, body, data')
    .eq('source_entity_id', entityId)
    .eq('push_status', 'pending')
    .order('created_at', { ascending: false })
    .limit(5);

  if (notifError || !pendingList || pendingList.length === 0) {
    return new Response(JSON.stringify({ ok: true, processed: 0 }), {
      status: 200,
      headers: corsHeaders,
    });
  }

  let processed = 0;

  for (const notif of pendingList) {
    // Check recipient preferences
    const { data: prefs } = await adminClient
      .from('notification_preferences')
      .select(
        'push_enabled, new_message_enabled, listing_updates_enabled, listing_status_enabled, admin_notices_enabled'
      )
      .eq('user_id', notif.recipient_id)
      .maybeSingle();

    if (!isAllowedByPreferences(notif.type, prefs)) {
      await adminClient
        .from('notifications')
        .update({ push_status: 'skipped', push_error: 'disabled_by_user' })
        .eq('id', notif.id);
      processed += 1;
      continue;
    }

    // Fetch recipient's active push tokens
    const { data: tokens } = await adminClient
      .from('push_tokens')
      .select('id, expo_push_token')
      .eq('user_id', notif.recipient_id)
      .eq('is_active', true);

    if (!tokens || tokens.length === 0) {
      await adminClient
        .from('notifications')
        .update({ push_status: 'skipped', push_error: 'no_active_tokens' })
        .eq('id', notif.id);
      processed += 1;
      continue;
    }

    const messages = tokens.map((t) => ({
      to: t.expo_push_token,
      title: notif.title,
      body: notif.body,
      sound: 'default',
      channelId: 'bidal-default',
      data: {
        ...(typeof notif.data === 'object' && notif.data !== null
          ? notif.data
          : {}),
        notificationId: notif.id,
      },
    }));

    try {
      const response = await fetch(EXPO_PUSH_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        await adminClient
          .from('notifications')
          .update({
            push_status: 'failed',
            push_error: `expo_http_${response.status}`,
          })
          .eq('id', notif.id);
        processed += 1;
        continue;
      }

      const payload = (await response.json()) as {
        data?: Array<{
          status?: string;
          details?: { error?: string };
        }>;
      };

      const tickets = Array.isArray(payload.data) ? payload.data : [];
      let anySent = false;
      const staleTokenIds: string[] = [];

      tickets.forEach((ticket, idx) => {
        if (ticket.status === 'ok') {
          anySent = true;
        } else if (
          ticket.details?.error === 'DeviceNotRegistered' &&
          tokens[idx]
        ) {
          staleTokenIds.push(tokens[idx].id);
        }
      });

      if (staleTokenIds.length > 0) {
        await adminClient
          .from('push_tokens')
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .in('id', staleTokenIds);
      }

      await adminClient
        .from('notifications')
        .update({
          push_status: anySent ? 'sent' : 'failed',
          push_error: anySent ? null : 'expo_delivery_rejected',
        })
        .eq('id', notif.id);
      processed += 1;
    } catch {
      await adminClient
        .from('notifications')
        .update({
          push_status: 'failed',
          push_error: 'network_error',
        })
        .eq('id', notif.id);
      processed += 1;
    }
  }

  return new Response(JSON.stringify({ ok: true, processed }), {
    status: 200,
    headers: corsHeaders,
  });
});
