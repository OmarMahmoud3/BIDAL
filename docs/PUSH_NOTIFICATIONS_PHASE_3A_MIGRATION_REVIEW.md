# BIDAL Push Notifications — Phase 3A Migration Review Package (Revised Post-Audit)

**Date:** 2026-12-27  
**Mode:** LOCAL FILE PREPARATION ONLY — **MIGRATION NOT APPLIED TO SUPABASE**  
**Incorporates All Corrections From:** `docs/PUSH_NOTIFICATIONS_PHASE_3A_INDEPENDENT_SQL_AUDIT.md` (`AUDIT-H01`, `AUDIT-H02`, `AUDIT-H03`, `AUDIT-M01`, `AUDIT-M02`, `AUDIT-M03`, `AUDIT-L01`, `AUDIT-L02`)  
**Live DB Verified (Read-Only):** `crlskecxfavjcywlqspl` (`PostgreSQL 17.12`, `pgcrypto` in `extensions`, `service_role` `USAGE` on `public` = `true`, `private` = `false`)

---

## 1. Prepared Package Files (All Unapplied Locally)

1. **Migration:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql`
2. **Security & Concurrency Test Script (15 Tests):** `supabase/tests/push_notifications_phase_3a_security_tests.sql`
3. **Tier-1 Safe Structural Rollback:** `supabase/rollback/push_notifications_phase_3a_tier1.sql`
4. **Tier-2 Destructive Rollback (Separate Approval):** `supabase/rollback/push_notifications_phase_3a_tier2.sql`
5. **Audit Corrections Report:** `docs/PUSH_NOTIFICATIONS_PHASE_3A_CORRECTIONS_REPORT.md`

---

## 2. Inventory of Created & Modified Database Objects

| Object | Action | Purpose |
| --- | --- | --- |
| `public.device_installations` | CREATE TABLE | Stores Ed25519 installation public keys (`64-char hex`), `key_version`, and `revoked_at`. |
| `public.push_token_ownership_challenges` | CREATE TABLE | Ephemeral 120s one-time PoP challenges (`nonce_hash` SHA-256 only, `attempts <= 3`). |
| `public.push_delivery_tickets` | CREATE TABLE | Per-device, per-attempt (`dispatch_attempt`, `claim_token`) Expo ticket & receipt tracking with `uq_push_tickets_expo_ticket_id` and `uq_push_tickets_claim_token_device`. |
| `public.push_tokens.installation_id` | ALTER TABLE (ADD COLUMN + FK) | Nullable column on table (compatible with pre-Phase-4 rows) + **mandatory `NOT NULL` parameter** on `register_my_push_token` so new registrations are always transfer-capable. |
| `public.uq_push_tokens_active_token` | CREATE UNIQUE INDEX (partial) | Enforces **at most one** `is_active = true` row per `expo_push_token` at DB engine level. |
| `public.notifications` (`dispatch_attempts`, `last_dispatch_attempt_at`, `claim_token`) | ALTER TABLE (ADD COLUMNS + CHECK + INDEX) | Supports atomic claims, 2-minute lease recovery, failed-notification retries (`dispatch_attempts < 3`), and fenced one-way finalization. |
| `public.enforce_notification_update_rules()` | CREATE OR REPLACE | Preserves 100% of existing 10 immutable columns + `read_at` auto-fill + adds protection for 3 new columns (`SECURITY INVOKER`, `SET search_path = ''`). |
| `public.register_my_push_token`, `public.deactivate_my_push_token` | CREATE FUNCTION | Authenticated user RPCs (`SECURITY DEFINER`, `search_path = ''`, no blind takeover). |
| `public.service_register_device_installation`, `service_create_push_ownership_challenge`, `service_complete_push_ownership_transfer`, `service_claim_notification_for_dispatch`, `service_finalize_notification_dispatch` | CREATE FUNCTION | `service_role`-only RPCs in exposed `public` schema with both `REVOKE/GRANT` and runtime role checks. |

---

## 3. Exact Privilege & RLS Matrix

| Object | RLS Enabled | `PUBLIC` | `anon` | `authenticated` | `service_role` |
| --- | --- | --- | --- | --- | --- |
| `public.device_installations` | **YES** | NONE | NONE | NONE | `SELECT, INSERT, UPDATE` |
| `public.push_token_ownership_challenges` | **YES** | NONE | NONE | NONE | `SELECT, INSERT, UPDATE` |
| `public.push_delivery_tickets` | **YES** | NONE | NONE | NONE | `SELECT, INSERT, UPDATE` |
| `public.push_tokens` | **YES** (existing) | NONE | NONE | Owner RLS (unchanged) | Full (bypasses RLS) |
| `public.notifications` | **YES** (existing) | NONE | NONE | Recipient `SELECT, UPDATE` (13 immutable cols) | Full (bypasses RLS) |
| `public.register_my_push_token` | N/A | NONE | NONE | `EXECUTE` | Owner (`postgres`) |
| `public.deactivate_my_push_token` | N/A | NONE | NONE | `EXECUTE` | Owner (`postgres`) |
| `public.service_*` (all 5 functions) | N/A | NONE | NONE | NONE | `EXECUTE` + runtime role check |

---

## 4. Lock Hierarchy & Concurrency Proof

All token & challenge mutations acquire locks strictly in ascending order (`L1 < L2 < L3 < L4`):
- **L1 (User Rate Lock):** `pg_advisory_xact_lock(hashtextextended(user_id::text, 2147000201))`
- **L2 (Token Lock):** `pg_advisory_xact_lock(hashtextextended(token, 2147000101))`
- **L3 (Challenge Row Lock):** `SELECT ... FROM push_token_ownership_challenges ... FOR UPDATE` / `UPDATE`
- **L4 (Push Token Row Lock):** `UPDATE` / `INSERT ... ON CONFLICT ON CONSTRAINT push_tokens_user_token_unique`
- **Disjoint Tables:** `service_register_device_installation` (`ON CONFLICT (id) DO NOTHING` + `FOR UPDATE` on `device_installations`) and `service_claim/finalize_notification_dispatch` (single row on `notifications`). Zero lock-order inversions exist.

---

## 5. Dispatch Reliability & Honest Fencing Boundaries

- **At-Least-Once Guarantee (NOT Exactly-Once):** Expo Push API does not support 2PC or HTTP `Idempotency-Key`. An ambiguous HTTP timeout does not guarantee Expo did not accept the message.
- **Retry & Terminal Failure:** `service_claim_notification_for_dispatch` claims `'pending'` immediately and reclaims `'processing'` or `'failed'` after a 2-minute backoff **only while `dispatch_attempts < 3`** (`idx_notifications_pending_dispatch` covers all 3 eligible states). Once `dispatch_attempts = 3`, failed notifications become terminal.
- **One-Way Fenced Finalization:** `service_finalize_notification_dispatch` requires `id = p_notification_id AND claim_token = p_claim_token AND push_status = 'processing'`, preventing both stale zombie workers and duplicate finalization calls from overwriting a finalized status.
- **Multi-Attempt Ticket Traceability:** `push_delivery_tickets` preserves separate rows per `(notification_id, push_token_id, claim_token)` while preventing duplicate `expo_ticket_id` rows.

---

## 6. Backward Compatibility & Rollback Summary

- **Callers Audit:** Verified `0` existing callers of `register_my_push_token` / `deactivate_my_push_token` across `mobile-app/src`, `admin-dashboard/src`, and `supabase/functions`. Making `p_installation_id` mandatory on `register_my_push_token` has zero breaking impact on existing APKs (which still call direct `.from('push_tokens').upsert(...)` until Phase 4).
- **Tier-1 Rollback (`push_notifications_phase_3a_tier1.sql`):** Drops only the 7 RPCs and `idx_notifications_pending_dispatch`; preserves `uq_push_tokens_active_token`, ticket unique indexes, 13-column `enforce_notification_update_rules()`, and 100% of operational data.
- **Tier-2 Rollback (`push_notifications_phase_3a_tier2.sql`):** Explicit destructive purge requiring independent approval; restores the exact 10-column trigger in the same transaction that drops the 3 new `notifications` columns.

---

## 7. Unresolved Assumptions

1. Live Supabase Edge Runtime Deno support for `crypto.subtle.importKey('raw', ..., 'Ed25519')` + `crypto.subtle.verify('Ed25519', ...)` (to be tested in Phase 3B).
2. Remote Expo Dashboard FCM V1 Service Account Key active status (to be proven on physical Android build in Phase 5).
3. Sweeper (`2m`) & receipt poller (`15m`) scheduling mechanism in Phase 3B.
