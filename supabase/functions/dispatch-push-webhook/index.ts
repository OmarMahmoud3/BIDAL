import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const EXPO_TIMEOUT_MS = 15_000;

const jsonHeaders = {
  'Content-Type': 'application/json',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: jsonHeaders,
  });
}

function timingSafeEqualString(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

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

function channelForNotificationType(type: string): string {
  switch (type) {
    case 'new_message':
      return 'bidal-messages';
    case 'listing_update':
    case 'listing_status_change':
      return 'bidal-listings';
    case 'admin_notice':
      return 'bidal-admin';
    default:
      return 'bidal-default';
  }
}

interface ClaimedNotification {
  id: string;
  recipient_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  dispatch_attempts: number;
  claim_token: string;
}

interface ExpoTicket {
  status?: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const expectedSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN');

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    !expectedSecret ||
    expectedSecret.length < 32
  ) {
    return jsonResponse({ ok: false, error: 'Server configuration error' }, 500);
  }

  const providedSecret = req.headers.get('x-push-webhook-secret') ?? '';
  if (!providedSecret || !timingSafeEqualString(providedSecret, expectedSecret)) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  // Extract notification ID from either Supabase Database Webhook payload or internal sweeper payload
  const recordObj =
    typeof payload.record === 'object' && payload.record !== null
      ? (payload.record as Record<string, unknown>)
      : null;

  const notificationId =
    typeof recordObj?.id === 'string'
      ? recordObj.id.trim()
      : typeof payload.notificationId === 'string'
        ? payload.notificationId.trim()
        : '';

  if (!UUID_REGEX.test(notificationId)) {
    return jsonResponse({ ok: false, error: 'Invalid notification ID' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // 1. Atomic claim + fencing token (DB is sole source of truth for recipient, title, body, data)
  const { data: claimedData, error: claimError } = await adminClient.rpc(
    'service_claim_notification_for_dispatch',
    { p_notification_id: notificationId }
  );

  if (claimError) {
    return jsonResponse({ ok: false, error: 'Claim RPC failed' }, 500);
  }

  if (!claimedData) {
    return jsonResponse(
      { ok: true, skipped: true, reason: 'not_claimable' },
      200
    );
  }

  const notif = claimedData as ClaimedNotification;

  // 2. Check recipient notification preferences
  const { data: prefs } = await adminClient
    .from('notification_preferences')
    .select(
      'push_enabled, new_message_enabled, listing_updates_enabled, listing_status_enabled, admin_notices_enabled'
    )
    .eq('user_id', notif.recipient_id)
    .maybeSingle();

  if (!isAllowedByPreferences(notif.type, prefs)) {
    await adminClient.rpc('service_finalize_notification_dispatch', {
      p_notification_id: notif.id,
      p_claim_token: notif.claim_token,
      p_final_status: 'skipped',
      p_push_error: 'disabled_by_user',
    });
    return jsonResponse(
      { ok: true, status: 'skipped', reason: 'disabled_by_user' },
      200
    );
  }

  // 3. Fetch recipient's active push tokens
  const { data: tokens, error: tokensError } = await adminClient
    .from('push_tokens')
    .select('id, expo_push_token')
    .eq('user_id', notif.recipient_id)
    .eq('is_active', true);

  if (tokensError) {
    await adminClient.rpc('service_finalize_notification_dispatch', {
      p_notification_id: notif.id,
      p_claim_token: notif.claim_token,
      p_final_status: 'failed',
      p_push_error: 'token_lookup_error',
    });
    return jsonResponse({ ok: false, error: 'Token lookup error' }, 500);
  }

  if (!tokens || tokens.length === 0) {
    await adminClient.rpc('service_finalize_notification_dispatch', {
      p_notification_id: notif.id,
      p_claim_token: notif.claim_token,
      p_final_status: 'skipped',
      p_push_error: 'no_active_tokens',
    });
    return jsonResponse(
      { ok: true, status: 'skipped', reason: 'no_active_tokens' },
      200
    );
  }

  // 4. Build high-priority Expo Push messages (supports Android Doze / lock-screen delivery)
  const channelId = channelForNotificationType(notif.type);
  const messages = tokens.map((t) => ({
    to: t.expo_push_token,
    title: notif.title,
    body: notif.body,
    sound: 'default',
    priority: 'high',
    channelId,
    data: {
      ...(typeof notif.data === 'object' && notif.data !== null
        ? notif.data
        : {}),
      notificationId: notif.id,
      type: notif.type,
    },
  }));

  // 5. Call Expo Push API with 15-second AbortController timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), EXPO_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (expoAccessToken) {
      headers.Authorization = `Bearer ${expoAccessToken}`;
    }

    const response = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!response.ok) {
      await adminClient.rpc('service_finalize_notification_dispatch', {
        p_notification_id: notif.id,
        p_claim_token: notif.claim_token,
        p_final_status: 'failed',
        p_push_error: `expo_http_${response.status}`,
      });
      return jsonResponse(
        { ok: false, status: 'failed', error: `expo_http_${response.status}` },
        502
      );
    }

    const expoPayload = (await response.json()) as { data?: ExpoTicket[] };
    const tickets = Array.isArray(expoPayload.data) ? expoPayload.data : [];

    let anySent = false;
    const staleTokenIds: string[] = [];
    const ticketRows: Array<Record<string, unknown>> = [];

    tokens.forEach((token, idx) => {
      const ticket = tickets[idx];
      const isOk = ticket?.status === 'ok';
      const errorCode = ticket?.details?.error ?? (isOk ? null : 'unknown_error');

      if (isOk) {
        anySent = true;
      } else if (errorCode === 'DeviceNotRegistered') {
        staleTokenIds.push(token.id);
      }

      ticketRows.push({
        notification_id: notif.id,
        push_token_id: token.id,
        dispatch_attempt: notif.dispatch_attempts,
        claim_token: notif.claim_token,
        expo_ticket_id: isOk && typeof ticket?.id === 'string' ? ticket.id : null,
        ticket_status: isOk ? 'ok' : 'error',
        receipt_status: isOk ? 'pending' : 'not_applicable',
        error_code: errorCode,
      });
    });

    if (ticketRows.length > 0) {
      await adminClient.from('push_delivery_tickets').insert(ticketRows);
    }

    if (staleTokenIds.length > 0) {
      await adminClient
        .from('push_tokens')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .in('id', staleTokenIds);
    }

    const finalStatus = anySent ? 'sent' : 'failed';
    const pushError = anySent ? null : 'expo_delivery_rejected';

    await adminClient.rpc('service_finalize_notification_dispatch', {
      p_notification_id: notif.id,
      p_claim_token: notif.claim_token,
      p_final_status: finalStatus,
      p_push_error: pushError,
    });

    return jsonResponse(
      {
        ok: anySent,
        status: finalStatus,
        ticketsRecorded: ticketRows.length,
        deactivatedTokens: staleTokenIds.length,
      },
      200
    );
  } catch (err) {
    clearTimeout(timeoutId);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const errCode = isAbort ? 'expo_timeout_15s' : 'expo_network_error';

    await adminClient.rpc('service_finalize_notification_dispatch', {
      p_notification_id: notif.id,
      p_claim_token: notif.claim_token,
      p_final_status: 'failed',
      p_push_error: errCode,
    });

    return jsonResponse({ ok: false, status: 'failed', error: errCode }, 504);
  }
});
