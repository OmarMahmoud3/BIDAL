-- ============================================================================
-- BIDAL Push Notifications — Phase 3A Comprehensive Security & Regression Tests
-- File: supabase/tests/push_notifications_phase_3a_security_tests.sql
--
-- STATUS: PREPARED — NOT YET EXECUTED AGAINST REMOTE SUPABASE DATABASE
-- USAGE:  Execute ONLY AFTER Phase 3A migration is approved & applied.
--         Runs inside BEGIN; ... ROLLBACK; leaving zero synthetic data behind.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_user_a     uuid := 'e1111111-1111-4111-8111-111111111111';
  v_user_b     uuid := 'e2222222-2222-4222-8222-222222222222';
  v_attacker   uuid := 'e3333333-3333-4333-8333-333333333333';
  v_inst_d     uuid := 'f1111111-1111-4111-8111-111111111111';
  v_inst_atk   uuid := 'f2222222-2222-4222-8222-222222222222';
  v_inst_rev   uuid := 'f3333333-3333-4333-8333-333333333333';
  v_pub_d      text := repeat('a', 64);
  v_pub_atk    text := repeat('b', 64);
  v_pub_rev    text := repeat('c', 64);
  v_tok_1      text := 'ExponentPushToken[TEST_PHASE3A_DEV1]';
  v_tok_2      text := 'ExponentPushToken[TEST_PHASE3A_DEV2]';
  v_tok_3      text := 'ExponentPushToken[TEST_PHASE3A_DEV3]';
  v_tok_4      text := 'ExponentPushToken[TEST_PHASE3A_DEV4]';
  v_tok_5      text := 'ExponentPushToken[TEST_PHASE3A_DEV5]';
  v_tok_1_id   uuid;
  v_res        jsonb;
  v_ch         jsonb;
  v_ch_id      uuid;
  v_nonce      text;
  v_notif_id   uuid;
  v_claim1     jsonb;
  v_claim2     jsonb;
  v_claim3     jsonb;
  v_claim4     jsonb;
  v_final_ok   boolean;
  v_deact_ok   boolean;
  v_active_c   integer;
  v_read_at    timestamptz;
  v_tkt_cnt    integer;
BEGIN
  -- 1. Privilege metadata verification
  IF has_table_privilege('anon', 'public.device_installations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.device_installations', 'SELECT')
     OR has_table_privilege('authenticated', 'public.push_token_ownership_challenges', 'SELECT')
     OR has_table_privilege('authenticated', 'public.push_delivery_tickets', 'SELECT')
     OR has_function_privilege('anon', 'public.register_my_push_token(text, text, uuid, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.deactivate_my_push_token(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.service_register_device_installation(uuid, text, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.service_create_push_ownership_challenge(uuid, uuid, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.service_claim_notification_for_dispatch(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.service_finalize_notification_dispatch(uuid, uuid, text, text)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'FAIL-01: Privilege boundary violated on Phase 3A objects';
  END IF;

  -- 2. Actual runtime role enforcement using SET LOCAL ROLE anon & authenticated
  BEGIN
    SET LOCAL ROLE anon;
    BEGIN
      PERFORM public.register_my_push_token(v_tok_1, 'android', v_inst_d, 'Anon');
      RAISE EXCEPTION 'FAIL-02a: anon executed register_my_push_token';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.service_claim_notification_for_dispatch(pg_catalog.gen_random_uuid());
      RAISE EXCEPTION 'FAIL-02b: anon executed service_claim_notification_for_dispatch';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;
  END;

  BEGIN
    SET LOCAL ROLE authenticated;
    BEGIN
      PERFORM public.service_register_device_installation(v_inst_d, v_pub_d, 'ed25519');
      RAISE EXCEPTION 'FAIL-02c: authenticated executed service_register_device_installation';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM public.service_create_push_ownership_challenge(v_user_a, v_inst_d, v_tok_1);
      RAISE EXCEPTION 'FAIL-02d: authenticated executed service_create_push_ownership_challenge';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM 1 FROM public.push_delivery_tickets LIMIT 1;
      RAISE EXCEPTION 'FAIL-02e: authenticated read push_delivery_tickets';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    RESET ROLE;
  END;

  -- Setup synthetic users & installations (rolled back at end)
  INSERT INTO auth.users (id, email, aud, role, created_at, updated_at)
  VALUES
    (v_user_a,   'p3a-a@test.local',   'authenticated', 'authenticated', now(), now()),
    (v_user_b,   'p3a-b@test.local',   'authenticated', 'authenticated', now(), now()),
    (v_attacker, 'p3a-atk@test.local', 'authenticated', 'authenticated', now(), now());

  INSERT INTO public.profiles (id, full_name, account_status)
  VALUES
    (v_user_a,   'P3A User A',   'active'),
    (v_user_b,   'P3A User B',   'active'),
    (v_attacker, 'P3A Attacker', 'active')
  ON CONFLICT (id) DO NOTHING;

  -- 3. Idempotent installation registration + key conflict guard (AUDIT-L02)
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  v_res := public.service_register_device_installation(v_inst_d, v_pub_d, 'ed25519');
  IF (v_res->>'already_registered')::boolean <> false THEN
    RAISE EXCEPTION 'FAIL-03a: First registration should return already_registered=false';
  END IF;
  v_res := public.service_register_device_installation(v_inst_d, v_pub_d, 'ed25519');
  IF (v_res->>'already_registered')::boolean <> true THEN
    RAISE EXCEPTION 'FAIL-03b: Idempotent re-registration should return already_registered=true';
  END IF;
  BEGIN
    PERFORM public.service_register_device_installation(v_inst_d, v_pub_atk, 'ed25519');
    RAISE EXCEPTION 'FAIL-03c: Key conflict should raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL;
  END;

  PERFORM public.service_register_device_installation(v_inst_atk, v_pub_atk, 'ed25519');
  PERFORM public.service_register_device_installation(v_inst_rev, v_pub_rev, 'ed25519');

  -- 4. Mandatory p_installation_id (AUDIT-M02) + Multi-device registration
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  BEGIN
    PERFORM public.register_my_push_token(v_tok_1, 'android', NULL, 'No Install ID');
    RAISE EXCEPTION 'FAIL-04a: NULL installation_id must be rejected';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;

  v_res := public.register_my_push_token(v_tok_1, 'android', v_inst_d, 'Pixel 8');
  v_tok_1_id := (v_res->>'id')::uuid;
  IF (v_res->>'status') <> 'registered' THEN
    RAISE EXCEPTION 'FAIL-04b: User A registration failed: %', v_res;
  END IF;

  v_res := public.register_my_push_token(v_tok_2, 'android', v_inst_d, 'Pixel Tablet');
  IF (v_res->>'status') <> 'registered' THEN
    RAISE EXCEPTION 'FAIL-04c: Multi-device registration failed: %', v_res;
  END IF;

  -- 5. Deactivation before sign-out + frictionless re-registration by User B
  v_deact_ok := public.deactivate_my_push_token(v_tok_2);
  IF v_deact_ok <> true THEN
    RAISE EXCEPTION 'FAIL-05a: deactivate_my_push_token should return true';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_res := public.register_my_push_token(v_tok_2, 'android', v_inst_d, 'Pixel Tablet');
  IF (v_res->>'status') <> 'registered' THEN
    RAISE EXCEPTION 'FAIL-05b: After clean deactivation, User B should register without challenge: %', v_res;
  END IF;

  -- 6. Direct takeover blocked + Installation mismatch blocked
  PERFORM set_config('request.jwt.claim.sub', v_attacker::text, true);
  v_res := public.register_my_push_token(v_tok_1, 'android', v_inst_atk, 'Attacker Phone');
  IF (v_res->>'status') <> 'challenge_required' OR (v_res->>'registered')::boolean <> false THEN
    RAISE EXCEPTION 'FAIL-06a: Direct takeover should return challenge_required: %', v_res;
  END IF;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  BEGIN
    PERFORM public.service_create_push_ownership_challenge(v_attacker, v_inst_atk, v_tok_1);
    RAISE EXCEPTION 'FAIL-06b: Mismatched installation should raise 42501';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  -- 7. Three-strike lockout + Cross-user check + Per-token 60s cooldown
  v_ch := public.service_create_push_ownership_challenge(v_user_b, v_inst_d, v_tok_1);
  v_ch_id := (v_ch->>'challenge_id')::uuid;
  v_nonce := v_ch->>'nonce';

  -- Per-token 60s cooldown blocks immediate second challenge on same token
  BEGIN
    PERFORM public.service_create_push_ownership_challenge(v_user_b, v_inst_d, v_tok_1);
    RAISE EXCEPTION 'FAIL-07a: 60s per-token cooldown should raise P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  -- Cross-user rejected
  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_attacker, v_nonce, true, 'android', 'Pixel 8');
  IF (v_res->>'code') <> 'INVALID_CHALLENGE' THEN
    RAISE EXCEPTION 'FAIL-07b: Cross-user should return INVALID_CHALLENGE';
  END IF;

  -- 3 wrong signatures lock the challenge
  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, false, 'android', 'Pixel 8');
  IF (v_res->>'attempts_remaining')::int <> 2 THEN RAISE EXCEPTION 'FAIL-07c'; END IF;
  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, false, 'android', 'Pixel 8');
  IF (v_res->>'attempts_remaining')::int <> 1 THEN RAISE EXCEPTION 'FAIL-07d'; END IF;
  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, false, 'android', 'Pixel 8');
  IF (v_res->>'attempts_remaining')::int <> 0 THEN RAISE EXCEPTION 'FAIL-07e'; END IF;

  -- 4th call even with valid signature must fail (challenge burned at 3rd strike)
  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, true, 'android', 'Pixel 8');
  IF (v_res->>'ok')::boolean <> false OR (v_res->>'code') NOT IN ('CHALLENGE_ALREADY_USED', 'CHALLENGE_LOCKED') THEN
    RAISE EXCEPTION 'FAIL-07f: Locked challenge should stay rejected: %', v_res;
  END IF;

  -- 8. Expired challenge rejected (CHALLENGE_EXPIRED)
  UPDATE public.push_token_ownership_challenges SET created_at = now() - interval '2 minutes' WHERE id = v_ch_id;
  v_ch := public.service_create_push_ownership_challenge(v_user_b, v_inst_d, v_tok_1);
  v_ch_id := (v_ch->>'challenge_id')::uuid;
  v_nonce := v_ch->>'nonce';
  UPDATE public.push_token_ownership_challenges SET expires_at = now() - interval '1 second' WHERE id = v_ch_id;

  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, true, 'android', 'Pixel 8');
  IF (v_res->>'code') <> 'CHALLENGE_EXPIRED' THEN
    RAISE EXCEPTION 'FAIL-08: Expired challenge should return CHALLENGE_EXPIRED: %', v_res;
  END IF;

  -- 9. Revoked installation during challenge window rejected (AUDIT-M01)
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM public.register_my_push_token(v_tok_3, 'android', v_inst_rev, 'Revoke Phone');

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  v_ch := public.service_create_push_ownership_challenge(v_user_b, v_inst_rev, v_tok_3);
  v_ch_id := (v_ch->>'challenge_id')::uuid;
  v_nonce := v_ch->>'nonce';
  UPDATE public.device_installations SET revoked_at = now() WHERE id = v_inst_rev;

  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, true, 'android', 'Revoke Phone');
  IF (v_res->>'code') <> 'INSTALLATION_REVOKED' THEN
    RAISE EXCEPTION 'FAIL-09: Revoked installation should return INSTALLATION_REVOKED: %', v_res;
  END IF;

  -- 10. Per-user 3/15m rate limit (User B already has 3 challenges in last 15m -> 4th MUST fail P0001)
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM public.register_my_push_token(v_tok_4, 'android', v_inst_d, 'Phone 4');

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);
  BEGIN
    PERFORM public.service_create_push_ownership_challenge(v_user_b, v_inst_d, v_tok_4);
    RAISE EXCEPTION 'FAIL-10: 4th challenge in 15m for User B must raise P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL;
  END;

  -- 11. Valid PoP transfer (A -> B) + Single active owner + Replay blocked
  UPDATE public.push_token_ownership_challenges SET created_at = now() - interval '20 minutes' WHERE requester_user_id = v_user_b;
  v_ch := public.service_create_push_ownership_challenge(v_user_b, v_inst_d, v_tok_1);
  v_ch_id := (v_ch->>'challenge_id')::uuid;
  v_nonce := v_ch->>'nonce';

  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, true, 'android', 'Pixel 8');
  IF (v_res->>'ok')::boolean <> true THEN
    RAISE EXCEPTION 'FAIL-11a: Valid transfer failed: %', v_res;
  END IF;

  SELECT count(*)::int INTO v_active_c FROM public.push_tokens WHERE expo_push_token = v_tok_1 AND is_active = true;
  IF v_active_c <> 1 THEN
    RAISE EXCEPTION 'FAIL-11b: Expected 1 active owner, got %', v_active_c;
  END IF;

  v_res := public.service_complete_push_ownership_transfer(v_ch_id, v_user_b, v_nonce, true, 'android', 'Pixel 8');
  IF (v_res->>'code') <> 'CHALLENGE_ALREADY_USED' THEN
    RAISE EXCEPTION 'FAIL-11c: Replay should return CHALLENGE_ALREADY_USED';
  END IF;

  -- 12. Dispatch claim, failed retry (AUDIT-H01), lease expiry recovery, terminal limit, duplicate finalize (AUDIT-H02)
  INSERT INTO public.notifications (recipient_id, type, title, body, push_status)
  VALUES (v_user_b, 'admin_notice', 'Test', 'Controlled dispatch test', 'pending')
  RETURNING id INTO v_notif_id;

  -- Attempt 1: claim -> fail with 503
  v_claim1 := public.service_claim_notification_for_dispatch(v_notif_id);
  IF v_claim1 IS NULL OR (v_claim1->>'dispatch_attempts')::int <> 1 THEN RAISE EXCEPTION 'FAIL-12a'; END IF;
  IF public.service_claim_notification_for_dispatch(v_notif_id) IS NOT NULL THEN RAISE EXCEPTION 'FAIL-12b: Duplicate claim must return NULL'; END IF;
  IF public.service_finalize_notification_dispatch(v_notif_id, pg_catalog.gen_random_uuid(), 'failed', 'stale') <> false THEN RAISE EXCEPTION 'FAIL-12c: Stale token rejected'; END IF;
  IF public.service_finalize_notification_dispatch(v_notif_id, (v_claim1->>'claim_token')::uuid, 'failed', 'expo_http_503') <> true THEN RAISE EXCEPTION 'FAIL-12d'; END IF;
  -- Duplicate finalize with same claim_token must fail (AUDIT-H02)
  IF public.service_finalize_notification_dispatch(v_notif_id, (v_claim1->>'claim_token')::uuid, 'sent', NULL) <> false THEN RAISE EXCEPTION 'FAIL-12e: Duplicate finalize must return false'; END IF;

  -- Attempt 2: failed row reclaimed after 2m backoff (AUDIT-H01), then simulate crash (stays processing > 2m)
  UPDATE public.notifications SET last_dispatch_attempt_at = now() - interval '3 minutes' WHERE id = v_notif_id;
  v_claim2 := public.service_claim_notification_for_dispatch(v_notif_id);
  IF v_claim2 IS NULL OR (v_claim2->>'dispatch_attempts')::int <> 2 THEN RAISE EXCEPTION 'FAIL-12f: Failed retry claim failed'; END IF;

  -- Attempt 3: stale processing lease recovered after 2m -> finalize 'sent'
  UPDATE public.notifications SET last_dispatch_attempt_at = now() - interval '3 minutes' WHERE id = v_notif_id;
  v_claim3 := public.service_claim_notification_for_dispatch(v_notif_id);
  IF v_claim3 IS NULL OR (v_claim3->>'dispatch_attempts')::int <> 3 THEN RAISE EXCEPTION 'FAIL-12g: Lease expiry recovery failed'; END IF;
  IF public.service_finalize_notification_dispatch(v_notif_id, (v_claim3->>'claim_token')::uuid, 'sent', NULL) <> true THEN RAISE EXCEPTION 'FAIL-12h'; END IF;
  -- Overwriting 'sent' with 'failed' via same claim_token MUST fail (AUDIT-H02)
  IF public.service_finalize_notification_dispatch(v_notif_id, (v_claim3->>'claim_token')::uuid, 'failed', 'late_err') <> false THEN RAISE EXCEPTION 'FAIL-12i: Overwrite sent must fail'; END IF;

  -- Attempt 4: terminal limit (dispatch_attempts = 3) must NOT be reclaimed even if failed > 2m
  UPDATE public.notifications SET push_status = 'failed', last_dispatch_attempt_at = now() - interval '10 minutes' WHERE id = v_notif_id;
  v_claim4 := public.service_claim_notification_for_dispatch(v_notif_id);
  IF v_claim4 IS NOT NULL THEN RAISE EXCEPTION 'FAIL-12j: Terminal dispatch_attempts=3 must not be reclaimed'; END IF;

  -- 13. push_delivery_tickets multi-attempt traceability & uniqueness (AUDIT-H03)
  INSERT INTO public.push_delivery_tickets (notification_id, push_token_id, dispatch_attempt, claim_token, expo_ticket_id, ticket_status)
  VALUES
    (v_notif_id, v_tok_1_id, 1, (v_claim1->>'claim_token')::uuid, 'ticket-attempt-1', 'ok'),
    (v_notif_id, v_tok_1_id, 2, (v_claim2->>'claim_token')::uuid, 'ticket-attempt-2', 'ok');

  SELECT count(*)::int INTO v_tkt_cnt FROM public.push_delivery_tickets WHERE notification_id = v_notif_id AND push_token_id = v_tok_1_id;
  IF v_tkt_cnt <> 2 THEN RAISE EXCEPTION 'FAIL-13a: Expected 2 attempt tickets, got %', v_tkt_cnt; END IF;

  BEGIN
    INSERT INTO public.push_delivery_tickets (notification_id, push_token_id, dispatch_attempt, claim_token, expo_ticket_id, ticket_status)
    VALUES (v_notif_id, v_tok_1_id, 3, (v_claim3->>'claim_token')::uuid, 'ticket-attempt-1', 'ok');
    RAISE EXCEPTION 'FAIL-13b: Duplicate expo_ticket_id must raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL;
  END;

  BEGIN
    INSERT INTO public.push_delivery_tickets (notification_id, push_token_id, dispatch_attempt, claim_token, expo_ticket_id, ticket_status)
    VALUES (v_notif_id, v_tok_1_id, 1, (v_claim1->>'claim_token')::uuid, 'ticket-attempt-dup-claim', 'ok');
    RAISE EXCEPTION 'FAIL-13c: Duplicate (notification_id, push_token_id, claim_token) must raise 23505';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL;
  END;

  -- 14. Trigger guard + read_at auto-fill verification
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  BEGIN
    UPDATE public.notifications SET dispatch_attempts = 0 WHERE id = v_notif_id;
    RAISE EXCEPTION 'FAIL-14a: Client tampering with dispatch_attempts must be blocked';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    UPDATE public.notifications SET claim_token = pg_catalog.gen_random_uuid() WHERE id = v_notif_id;
    RAISE EXCEPTION 'FAIL-14b: Client tampering with claim_token must be blocked';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  UPDATE public.notifications SET is_read = true WHERE id = v_notif_id;
  SELECT read_at INTO v_read_at FROM public.notifications WHERE id = v_notif_id;
  IF v_read_at IS NULL THEN
    RAISE EXCEPTION 'FAIL-14c: read_at must be auto-populated when is_read becomes true';
  END IF;

  -- 15. Tier-1 Rollback regression check (inside this rolled-back test transaction)
  DROP FUNCTION IF EXISTS public.service_finalize_notification_dispatch(uuid, uuid, text, text);
  DROP FUNCTION IF EXISTS public.service_claim_notification_for_dispatch(uuid);
  DROP FUNCTION IF EXISTS public.service_complete_push_ownership_transfer(uuid, uuid, text, boolean, text, text);
  DROP FUNCTION IF EXISTS public.service_create_push_ownership_challenge(uuid, uuid, text);
  DROP FUNCTION IF EXISTS public.service_register_device_installation(uuid, text, text);
  DROP FUNCTION IF EXISTS public.deactivate_my_push_token(text);
  DROP FUNCTION IF EXISTS public.register_my_push_token(text, text, uuid, text);
  DROP INDEX IF EXISTS public.idx_notifications_pending_dispatch;

  -- After Tier-1 Rollback, 13-column trigger MUST still block client dispatch tampering
  BEGIN
    UPDATE public.notifications SET dispatch_attempts = 0 WHERE id = v_notif_id;
    RAISE EXCEPTION 'FAIL-15a: Post-Tier-1 trigger must still block dispatch_attempts tampering';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  -- After Tier-1 Rollback, uq_push_tokens_active_token MUST still prevent duplicate active owners
  BEGIN
    INSERT INTO public.push_tokens (user_id, expo_push_token, platform, is_active)
    VALUES (v_attacker, v_tok_1, 'android', true);
    RAISE EXCEPTION 'FAIL-15b: Post-Tier-1 unique active token index must still block duplicate active owner';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL;
  END;
END;
$$;

SELECT 'ALL_15_PHASE_3A_SECURITY_TESTS_PASSED' AS status;

ROLLBACK;
