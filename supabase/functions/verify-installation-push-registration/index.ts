import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_64_REGEX = /^[0-9a-f]{64}$/i;
const HEX_128_REGEX = /^[0-9a-f]{128}$/i;
const EXPO_TOKEN_REGEX =
  /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_=-]+\]$/;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders,
  });
}

function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.trim().toLowerCase();
  const out = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyEd25519Signature(
  publicKeyHex: string,
  signatureHex: string,
  canonicalMessage: string
): Promise<boolean> {
  try {
    const pubKeyBytes = hexToBytes(publicKeyHex);
    const sigBytes = hexToBytes(signatureHex);
    const msgBytes = new TextEncoder().encode(canonicalMessage);

    if (pubKeyBytes.length !== 32 || sigBytes.length !== 64) {
      return false;
    }

    const key = await crypto.subtle.importKey(
      'raw',
      pubKeyBytes,
      { name: 'Ed25519' },
      false,
      ['verify']
    );

    return await crypto.subtle.verify('Ed25519', key, sigBytes, msgBytes);
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ ok: false, code: 'SERVER_CONFIG_ERROR' }, 500);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED' }, 401);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !user) {
    return jsonResponse({ ok: false, code: 'UNAUTHORIZED' }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, code: 'INVALID_JSON' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  // --------------------------------------------------------------------------
  // Action 1: register_installation
  // --------------------------------------------------------------------------
  if (action === 'register_installation') {
    const installationId =
      typeof body.installationId === 'string' ? body.installationId.trim() : '';
    const publicKeyHex =
      typeof body.publicKeyHex === 'string'
        ? body.publicKeyHex.trim().toLowerCase()
        : '';

    if (!UUID_REGEX.test(installationId) || !HEX_64_REGEX.test(publicKeyHex)) {
      return jsonResponse({ ok: false, code: 'INVALID_PARAMETERS' }, 400);
    }

    const { data, error } = await adminClient.rpc(
      'service_register_device_installation',
      {
        p_installation_id: installationId,
        p_public_key_hex: publicKeyHex,
        p_algorithm: 'ed25519',
      }
    );

    if (error) {
      const status =
        error.code === '23505'
          ? 409
          : error.code === '42501'
            ? 403
            : error.code === '22023'
              ? 400
              : 500;
      return jsonResponse(
        { ok: false, code: error.message.split(':')[0] || 'REGISTRATION_ERROR' },
        status
      );
    }

    return jsonResponse({ ok: true, ...(data as Record<string, unknown>) }, 200);
  }

  // --------------------------------------------------------------------------
  // Action 2: request_challenge
  // --------------------------------------------------------------------------
  if (action === 'request_challenge') {
    const installationId =
      typeof body.installationId === 'string' ? body.installationId.trim() : '';
    const expoPushToken =
      typeof body.expoPushToken === 'string' ? body.expoPushToken.trim() : '';

    if (
      !UUID_REGEX.test(installationId) ||
      !EXPO_TOKEN_REGEX.test(expoPushToken)
    ) {
      return jsonResponse({ ok: false, code: 'INVALID_PARAMETERS' }, 400);
    }

    const { data, error } = await adminClient.rpc(
      'service_create_push_ownership_challenge',
      {
        p_requester_user_id: user.id,
        p_installation_id: installationId,
        p_expo_push_token: expoPushToken,
      }
    );

    if (error) {
      const code = error.message.split(':')[0] || 'CHALLENGE_ERROR';
      const status =
        error.code === 'P0001'
          ? 429
          : error.code === '42501'
            ? 403
            : error.code === '22023'
              ? 400
              : 500;
      return jsonResponse({ ok: false, code }, status);
    }

    const payload = data as {
      challenge_id: string;
      nonce: string;
      expires_at: string;
    };

    return jsonResponse(
      {
        ok: true,
        challengeId: payload.challenge_id,
        nonce: payload.nonce,
        expiresAt: payload.expires_at,
      },
      200
    );
  }

  // --------------------------------------------------------------------------
  // Action 3: verify_transfer
  // --------------------------------------------------------------------------
  if (action === 'verify_transfer') {
    const challengeId =
      typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const installationId =
      typeof body.installationId === 'string' ? body.installationId.trim() : '';
    const expoPushToken =
      typeof body.expoPushToken === 'string' ? body.expoPushToken.trim() : '';
    const nonce =
      typeof body.nonce === 'string' ? body.nonce.trim().toLowerCase() : '';
    const signatureHex =
      typeof body.signatureHex === 'string'
        ? body.signatureHex.trim().toLowerCase()
        : '';
    const platform =
      typeof body.platform === 'string'
        ? body.platform.trim().toLowerCase()
        : '';
    const deviceName =
      typeof body.deviceName === 'string' ? body.deviceName.trim() : null;

    if (
      !UUID_REGEX.test(challengeId) ||
      !UUID_REGEX.test(installationId) ||
      !EXPO_TOKEN_REGEX.test(expoPushToken) ||
      !HEX_64_REGEX.test(nonce) ||
      !HEX_128_REGEX.test(signatureHex) ||
      !['android', 'ios', 'web'].includes(platform)
    ) {
      return jsonResponse({ ok: false, code: 'INVALID_PARAMETERS' }, 400);
    }

    // Fetch stored installation public key bound to this challenge
    const { data: challengeRow } = await adminClient
      .from('push_token_ownership_challenges')
      .select('id, requester_user_id, installation_id, expo_push_token')
      .eq('id', challengeId)
      .maybeSingle();

    if (
      !challengeRow ||
      challengeRow.requester_user_id !== user.id ||
      challengeRow.installation_id !== installationId ||
      challengeRow.expo_push_token !== expoPushToken
    ) {
      return jsonResponse({ ok: false, code: 'INVALID_CHALLENGE' }, 403);
    }

    const { data: instRow } = await adminClient
      .from('device_installations')
      .select('public_key_hex, revoked_at')
      .eq('id', installationId)
      .maybeSingle();

    if (!instRow || instRow.revoked_at !== null) {
      return jsonResponse({ ok: false, code: 'INSTALLATION_REVOKED' }, 403);
    }

    // Canonical signed message format (Phase 2.4 contract)
    const canonicalMessage = `bidal:push-pop:v1:${challengeId}:${user.id}:${installationId}:${expoPushToken}:${nonce}`;
    const signatureValid = await verifyEd25519Signature(
      instRow.public_key_hex,
      signatureHex,
      canonicalMessage
    );

    // Always invoke atomic transfer RPC so invalid signatures increment attempts & enforce 3-strike lockout
    const { data: transferResult, error: transferError } =
      await adminClient.rpc('service_complete_push_ownership_transfer', {
        p_challenge_id: challengeId,
        p_requester_user_id: user.id,
        p_nonce: nonce,
        p_signature_valid: signatureValid,
        p_platform: platform,
        p_device_name: deviceName,
      });

    if (transferError) {
      return jsonResponse({ ok: false, code: 'TRANSFER_ERROR' }, 500);
    }

    const res = transferResult as Record<string, unknown>;
    return jsonResponse(res, res.ok === true ? 200 : 403);
  }

  return jsonResponse({ ok: false, code: 'UNSUPPORTED_ACTION' }, 400);
});
