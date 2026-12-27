# BIDAL Push Notifications — Phase 3A Corrections Report

**Date:** 2026-12-27  
**Mode:** LOCAL FILE IMPLEMENTATION ONLY — **ZERO REMOTE SQL EXECUTED; MIGRATION NOT APPLIED TO SUPABASE**  
**Source Audit:** `docs/PUSH_NOTIFICATIONS_PHASE_3A_INDEPENDENT_SQL_AUDIT.md`

---

## 1. Remote Database Non-Execution Confirmation

- **Confirmed:** No SQL migration, DDL, DML, or test script was executed against Supabase (`crlskecxfavjcywlqspl`).
- **Confirmed:** No existing migrations, Edge Functions, mobile application files, Supabase secrets, or Git commits/pushes were touched.
- Only the 5 local Phase 3A package files + this report were updated/created.

---

## 2. Resolution Matrix (Original Findings → Exact File & Line References)

| Finding | Severity | Exact Location (After Fix) | Before Behavior | After Behavior |
| --- | --- | --- | --- | --- |
| **`AUDIT-H01`** Failed dispatch retry | **High** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:190-192, 806-845` | `service_claim_notification_for_dispatch` and `idx_notifications_pending_dispatch` only matched `'pending'` and stale `'processing'`; transient `'failed'` notifications were permanently stuck after attempt 1. | `service_claim_notification_for_dispatch` reclaims `n.push_status IN ('processing', 'failed')` after a 2-minute backoff **only while `n.dispatch_attempts < 3`**; `idx_notifications_pending_dispatch` indexes `WHERE push_status IN ('pending', 'processing', 'failed') AND dispatch_attempts < 3`; terminal failure at `dispatch_attempts = 3` is strictly enforced. |
| **`AUDIT-H02`** Finalization state transition | **High** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:870-909` | `service_finalize_notification_dispatch` matched only `id` and `claim_token`, allowing a duplicate call with the same `claim_token` to overwrite `'sent'` with `'failed'`. | Added `AND push_status = 'processing'` to the `UPDATE` predicate. Finalization is now a strict one-way transition returning `boolean` (`true` on single transition out of `'processing'`, `false` on stale or duplicate finalization). |
| **`AUDIT-H03`** Ticket attempt correlation & uniqueness | **High** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:130-173` | `push_delivery_tickets` lacked attempt/claim columns and had no partial unique indexes on `expo_ticket_id` or `(notification_id, push_token_id, claim_token)`. | Added `dispatch_attempt integer NOT NULL DEFAULT 1` (checked `1..10`), `claim_token uuid NULL`, `uq_push_tickets_expo_ticket_id` (`WHERE expo_ticket_id IS NOT NULL`), and `uq_push_tickets_claim_token_device` (`WHERE claim_token IS NOT NULL`). Multiple retry attempts remain fully representable without losing ticket history (At-Least-Once, NOT claiming exactly-once external delivery). |
| **`AUDIT-M01`** Revoked installation re-check | **Medium** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:715-726` | `service_complete_push_ownership_transfer` did not re-check `device_installations.revoked_at IS NULL` after challenge issuance (120s TOCTOU window). | Re-verifies `device_installations.revoked_at IS NULL` under `L2` + `L3` before transferring; if revoked, atomically burns challenge (`consumed_at = pg_catalog.now()`) and returns `{ ok: false, code: 'INSTALLATION_REVOKED' }`. |
| **`AUDIT-M02`** Mandatory `p_installation_id` | **Medium** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:236-267` | `register_my_push_token` defaulted `p_installation_id` to `NULL`, creating tokens permanently unable to transfer via PoP (`INSTALLATION_MISMATCH`). | Removed `DEFAULT NULL` and enforced `IF p_installation_id IS NULL THEN RAISE EXCEPTION ... ERRCODE = '22023'`. Caller audit confirmed **`0`** existing callers across `mobile-app/src`, `admin-dashboard/src`, and `supabase/functions` (existing APKs use direct `.upsert()`, not this RPC), so compatibility impact on deployed APKs is zero. |
| **`AUDIT-M03`** Security test suite expansion | **Medium** | `supabase/tests/push_notifications_phase_3a_security_tests.sql:1-374` | 11 tests running solely as `postgres` without `SET LOCAL ROLE`; missed cooldown, rate limit, 3-strike lockout, expired/revoked checks, failed retry, lease recovery, duplicate finalize, tickets, `read_at`, and Tier-1 rollback. | Expanded to **15 comprehensive rolled-back SQL tests** covering `SET LOCAL ROLE anon` & `authenticated`, all challenge failure paths, failed-notification retry, lease recovery, terminal limit, duplicate finalization, multi-attempt ticket uniqueness, `read_at IS NOT NULL`, and Tier-1 rollback regression. |
| **`AUDIT-L01`** Unqualified `gen_random_uuid()` | **Low** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:87, 131, 817` | Unqualified `gen_random_uuid()` used in table defaults and `service_claim_notification_for_dispatch`. | Qualified every occurrence as `pg_catalog.gen_random_uuid()` (verified 0 unqualified `gen_random_uuid()`, `digest()`, or `gen_random_bytes()`). |
| **`AUDIT-L02`** Concurrent first-time installation registration | **Low** | `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:400-467` | Two simultaneous first-time calls for the same `p_installation_id` could race on `INSERT` and raise `23505` even with identical `public_key_hex`. | Uses `INSERT ... ON CONFLICT (id) DO NOTHING` + `ROW_COUNT` check + fallback `SELECT ... FOR UPDATE` verifying identical key (returns `already_registered: true`) or rejecting differing key (`23505 INSTALLATION_KEY_CONFLICT`). |

---

## 3. Updated Package Files & Static Validation Results

| File | Status | Static Verification |
| --- | --- | --- |
| `supabase/migrations/20261227020000_push_notifications_phase_3a.sql` (913 lines) | Updated | Balanced `$$`, 7 `SECURITY DEFINER`, 8 `SET search_path = ''`, 0 unqualified `gen_random_uuid`/`digest`/`gen_random_bytes`, 0 `anon`/`PUBLIC` grants, all 3 new tables RLS-enabled, strict `L1→L2→L3→L4` lock order preserved. |
| `supabase/tests/push_notifications_phase_3a_security_tests.sql` (374 lines) | Updated | Balanced `$$`, wrapped in `BEGIN; ... ROLLBACK;`, covers all 15 invariants. **Actual execution status: NOT EXECUTED (awaiting re-audit & explicit authorization).** |
| `supabase/rollback/push_notifications_phase_3a_tier1.sql` (32 lines) | Updated | Non-destructive; preserves `uq_push_tokens_active_token`, ticket unique indexes, 13-column trigger, and all rows. |
| `supabase/rollback/push_notifications_phase_3a_tier2.sql` (87 lines) | Updated | Destructive transactional rollback (`BEGIN; ... COMMIT;`), explicitly gated for independent approval. |
| `docs/PUSH_NOTIFICATIONS_PHASE_3A_MIGRATION_REVIEW.md` | Updated | Synchronized with all 7 corrections. |

---

## 4. Remaining Assumptions & Out-of-Scope Phase 3B Items

1. **Live Database Execution Pending:** All 15 tests in `push_notifications_phase_3a_security_tests.sql` + multi-connection Node.js concurrency stress test (10 parallel challenge requests) have **NOT** been executed yet because Phase 3A migration remains unapplied per strict instructions.
2. **Phase 3B Verification Needed Later:** Live Supabase Edge Runtime `crypto.subtle.verify('Ed25519', ...)` test, scheduled sweeper (`2m`) & receipt poller (`15m`) deployment, and physical Android FCM V1 token verification in Phase 5.

---

### **FINAL VERDICT: READY FOR INDEPENDENT RE-AUDIT**
