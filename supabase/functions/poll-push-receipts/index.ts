import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_RECEIPTS_ENDPOINT = 'https://exp.host/--/api/v2/push/getReceipts';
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

interface ExpoReceipt {
  status?: 'ok' | 'error';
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

  let mode: 'all' | 'receipts' | 'sweep' = 'all';
  try {
    const body = (await req.json()) as { mode?: string };
    if (body.mode === 'receipts' || body.mode === 'sweep') {
      mode = body.mode;
    }
  } catch {
    // Empty body defaults to 'all'
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const summary = {
    receiptsChecked: 0,
    receiptsOk: 0,
    receiptsError: 0,
    tokensDeactivated: 0,
    sweptCandidates: 0,
    sweptDispatched: 0,
  };

  // --------------------------------------------------------------------------
  // 1. Poll Expo Push Receipts (tickets older than 15 minutes, max 100 per run)
  // --------------------------------------------------------------------------
  if (mode === 'all' || mode === 'receipts') {
    const fifteenMinutesAgo = new Date(
      Date.now() - 15 * 60 * 1000
    ).toISOString();

    const { data: pendingTickets } = await adminClient
      .from('push_delivery_tickets')
      .select('id, push_token_id, expo_ticket_id')
      .eq('ticket_status', 'ok')
      .eq('receipt_status', 'pending')
      .not('expo_ticket_id', 'is', null)
      .lte('created_at', fifteenMinutesAgo)
      .order('created_at', { ascending: true })
      .limit(100);

    if (pendingTickets && pendingTickets.length > 0) {
      const ticketIds = pendingTickets
        .map((t) => t.expo_ticket_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), EXPO_TIMEOUT_MS);

      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        };
        if (expoAccessToken) {
          headers.Authorization = `Bearer ${expoAccessToken}`;
        }

        const resp = await fetch(EXPO_RECEIPTS_ENDPOINT, {
          method: 'POST',
          headers,
          body: JSON.stringify({ ids: ticketIds }),
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (resp.ok) {
          const payload = (await resp.json()) as {
            data?: Record<string, ExpoReceipt>;
          };
          const receiptsMap = payload.data ?? {};
          const nowIso = new Date().toISOString();
          const staleTokenIds: string[] = [];

          for (const ticket of pendingTickets) {
            const expoId = ticket.expo_ticket_id;
            if (!expoId || !(expoId in receiptsMap)) continue;

            const receipt = receiptsMap[expoId];
            const isOk = receipt?.status === 'ok';
            const errorCode =
              receipt?.details?.error ?? (isOk ? null : 'receipt_error');

            await adminClient
              .from('push_delivery_tickets')
              .update({
                receipt_status: isOk ? 'ok' : 'error',
                error_code: errorCode,
                checked_at: nowIso,
              })
              .eq('id', ticket.id);

            summary.receiptsChecked += 1;
            if (isOk) {
              summary.receiptsOk += 1;
            } else {
              summary.receiptsError += 1;
              if (errorCode === 'DeviceNotRegistered') {
                staleTokenIds.push(ticket.push_token_id);
              }
            }
          }

          if (staleTokenIds.length > 0) {
            await adminClient
              .from('push_tokens')
              .update({ is_active: false, updated_at: nowIso })
              .in('id', staleTokenIds);
            summary.tokensDeactivated = staleTokenIds.length;
          }
        }
      } catch {
        clearTimeout(timeoutId);
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. Sweeper: Retry failed/pending/stale-processing notifications (< 3 attempts)
  // --------------------------------------------------------------------------
  if (mode === 'all' || mode === 'sweep') {
    const twentyFourHoursAgo = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();

    const { data: candidates } = await adminClient
      .from('notifications')
      .select('id, push_status, last_dispatch_attempt_at')
      .in('push_status', ['pending', 'processing', 'failed'])
      .lt('dispatch_attempts', 3)
      .gte('created_at', twentyFourHoursAgo)
      .order('created_at', { ascending: true })
      .limit(25);

    const eligible = (candidates ?? []).filter(
      (n) =>
        n.push_status === 'pending' ||
        (typeof n.last_dispatch_attempt_at === 'string' &&
          n.last_dispatch_attempt_at < twoMinutesAgo)
    );

    summary.sweptCandidates = eligible.length;

    const dispatchUrl = `${supabaseUrl}/functions/v1/dispatch-push-webhook`;
    for (const notif of eligible) {
      try {
        const res = await fetch(dispatchUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-push-webhook-secret': expectedSecret,
          },
          body: JSON.stringify({ notificationId: notif.id }),
        });
        if (res.ok) {
          summary.sweptDispatched += 1;
        }
      } catch {
        // Individual dispatch failure leaves row eligible for next sweep
      }
    }
  }

  return jsonResponse({ ok: true, ...summary }, 200);
});
