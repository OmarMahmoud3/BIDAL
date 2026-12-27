# BIDAL Push Notifications — Phase 3A Independent SQL Audit (READ-ONLY)

**Date:** 2026-12-27  
**Mode:** STRICT READ-ONLY INDEPENDENT AUDIT (Zero SQL executed, zero files in the Phase 3A package modified)  
**Audited Files:**
1. `supabase/migrations/20261227020000_push_notifications_phase_3a.sql` (868 lines)
2. `supabase/tests/push_notifications_phase_3a_security_tests.sql` (170 lines)
3. `supabase/rollback/push_notifications_phase_3a_tier1.sql` (30 lines)
4. `supabase/rollback/push_notifications_phase_3a_tier2.sql` (87 lines)
5. `docs/PUSH_NOTIFICATIONS_PHASE_3A_MIGRATION_REVIEW.md` (128 lines)

---

## 1. Executive Verdict

### **NOT APPROVED — BLOCKERS REMAIN**

While the Phase 3A package demonstrates strong foundational security (RLS enabled on all 3 new tables, zero `anon`/`PUBLIC` grants, strict `L1 → L2 → L3 → L4` lock ordering with zero deadlock paths, and faithful preservation of `enforce_notification_update_rules()`), independent line-by-line inspection of the actual SQL uncovered **3 High-severity defects** and **3 Medium-severity defects** that must be corrected before authorizing database execution:
- Transient `'failed'` notifications can **never** be retried (`AUDIT-H02`).
- `service_finalize_notification_dispatch` can overwrite `'sent'` with `'failed'` on duplicate finalization (`AUDIT-H03`).
- `push_delivery_tickets` lacks `dispatch_attempt`, `claim_token`, and partial uniqueness on `expo_ticket_id` (`AUDIT-H04`).
- `register_my_push_token` allows `p_installation_id = NULL`, which permanently bricks future PoP transfers (`AUDIT-M02`).
- `service_complete_push_ownership_transfer` does not re-check `device_installations.revoked_at IS NULL` (`AUDIT-M01`).
- The SQL test script has material coverage gaps and runs as `postgres` without `SET LOCAL ROLE` (`AUDIT-M03`).

---

## 2. Classified Findings (Exact File & Line References)

### Critical (0)
*None.*

### High (3)

#### [AUDIT-H01 / Dispatch Retry Dead-End] `service_claim_notification_for_dispatch` Never Retries `push_status = 'failed'`
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:795-801` and index at lines `157-159`.
- **Actual SQL:**
  ```sql
  AND (
    n.push_status = 'pending'
    OR (
      n.push_status = 'processing'
      AND n.last_dispatch_attempt_at < (pg_catalog.now() - interval '2 minutes')
    )
  )
  ```
- **Reproducible Logical Failure Scenario:**
  1. Worker 1 claims notification (`dispatch_attempts = 1`, `push_status = 'processing'`).
  2. Expo Push API returns transient `HTTP 503`.
  3. Worker 1 calls `service_finalize_notification_dispatch(id, claim_token, 'failed', 'expo_http_503')`.
  4. Two minutes later, the sweeper calls `service_claim_notification_for_dispatch(id)`.
  5. Because `push_status = 'failed'` is excluded from the `WHERE` clause (and from `idx_notifications_pending_dispatch`), the function returns `NULL` forever — transient failures are **never retried**, contradicting `dispatch_attempts < 3`.
- **Required Correction:** Add `OR (n.push_status = 'failed' AND n.last_dispatch_attempt_at < (pg_catalog.now() - interval '2 minutes'))` to `service_claim_notification_for_dispatch`, and extend `idx_notifications_pending_dispatch` to `WHERE push_status IN ('pending', 'processing', 'failed') AND dispatch_attempts < 3`.

#### [AUDIT-H02 / Finalization Overwrite] `service_finalize_notification_dispatch` Missing `AND push_status = 'processing'`
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:849-854`.
- **Reproducible Logical Failure Scenario:**
  1. Worker 1 claims notification with `claim_token = C1` and sends push successfully, calling `service_finalize_notification_dispatch(id, C1, 'sent', NULL)`.
  2. A post-send logging/cleanup exception in Worker 1 enters its `catch` block and invokes `service_finalize_notification_dispatch(id, C1, 'failed', 'post_send_error')`.
  3. Because `WHERE id = p_notification_id AND claim_token = p_claim_token` still matches `C1`, `'sent'` is overwritten with `'failed'` (and would then trigger an unwanted retry once `AUDIT-H01` is fixed!).
- **Required Correction:** Add `AND push_status = 'processing'` to the `UPDATE` predicate so finalization is strictly a one-way transition out of `'processing'`.

#### [AUDIT-H03 / Multi-Attempt Ticket Traceability] `push_delivery_tickets` Lacks Attempt/Claim Correlation & Ticket Uniqueness
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:116-139`.
- **Audit Area A Simulation:**
  1. Worker 1 (`attempt = 1`, `claim_token = C1`) sends to Expo → Expo accepts (`Ticket_1`) → Worker 1 crashes before persisting `Ticket_1`.
  2. Lease expires after 2 minutes. Worker 2 (`attempt = 2`, `claim_token = C2`) retries → Expo accepts (`Ticket_2`) → Worker 2 persists `Ticket_2`.
  3. Even if Worker 1 somehow recovers and persists `Ticket_1` later:
     - **Good:** Because there is NO `UNIQUE (notification_id, push_token_id)` constraint, both rows CAN be stored without overwriting each other.
     - **Gap:** Without `dispatch_attempt` and `claim_token` columns, operators cannot correlate tickets to specific claims/workers, and without a partial unique index on `expo_ticket_id` (`WHERE expo_ticket_id IS NOT NULL`), duplicate inserts of the exact same Expo ticket ID could cause redundant receipt polling.
- **Required Correction:** Add `dispatch_attempt integer NOT NULL DEFAULT 1`, `claim_token uuid NULL`, `CREATE UNIQUE INDEX uq_push_tickets_expo_ticket_id ON public.push_delivery_tickets (expo_ticket_id) WHERE expo_ticket_id IS NOT NULL`, and `CREATE UNIQUE INDEX uq_push_tickets_claim_token_device ON public.push_delivery_tickets (notification_id, push_token_id, claim_token) WHERE claim_token IS NOT NULL`.

---

### Medium (3)

#### [AUDIT-M01 / Revocation TOCTOU] `service_complete_push_ownership_transfer` Does Not Re-Check `device_installations.revoked_at IS NULL`
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:640-730`.
- **Reproducible Logical Failure Scenario:**
  1. Installation `D` is active at `t = 0s`; challenge `C` is created (`expires_at = t + 120s`).
  2. At `t = 30s`, Installation `D` is revoked (`revoked_at = now()`).
  3. At `t = 45s`, `service_complete_push_ownership_transfer` executes without re-checking `device_installations.revoked_at IS NULL`, transferring token ownership to a revoked installation!
- **Required Correction:** Inside `service_complete_push_ownership_transfer` (under `L2`), verify `EXISTS (SELECT 1 FROM public.device_installations di WHERE di.id = v_ch.installation_id AND di.revoked_at IS NULL)`; if revoked, mark challenge consumed and return `{ ok: false, code: 'INSTALLATION_REVOKED' }`.

#### [AUDIT-M02 / Permanent Transfer Lockout] `register_my_push_token` Allows `p_installation_id = NULL`
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:220, 251-263, 500-503`.
- **Reproducible Logical Failure Scenario:**
  1. User A calls `register_my_push_token(T1, 'android', NULL, 'Phone')` → succeeds with `push_tokens.installation_id = NULL`.
  2. User B on the same phone later calls `service_create_push_ownership_challenge(B, inst_D, T1)`.
  3. Line `500` evaluates `IF v_owner_installation_id IS DISTINCT FROM p_installation_id` (`NULL IS DISTINCT FROM inst_D` = `TRUE`), raising `42501 INSTALLATION_MISMATCH` permanently!
- **Required Correction:** Make `p_installation_id uuid` **mandatory (`NOT NULL`)** in `register_my_push_token` (old APKs do not call `register_my_push_token` at all — they call direct `.upsert()`, so requiring `p_installation_id` on the new RPC has zero backward-compatibility penalty and prevents `NULL` installation rows!).

#### [AUDIT-M03 / Test Coverage & False-Confidence Role Check]
- **Location:** `supabase/tests/push_notifications_phase_3a_security_tests.sql:29-170`.
- **Defects Found:**
  1. Runs entirely as `postgres` without `SET LOCAL ROLE authenticated` / `SET LOCAL ROLE anon` — so `current_user NOT IN ('postgres', ...)` in all 5 `service_*` RPCs is never truly exercised against an unprivileged role.
  2. Missing tests for: expired challenge, 3-strike lockout, `3/15m` per-user rate limit, `60s` per-token cooldown, `deactivate_my_push_token`, lease expiry recovery (`> 2m`), failed-notification retry, `push_delivery_tickets` multi-attempt insert, `read_at IS NOT NULL` assertion, and Tier-1 rollback regression.

---

### Low (2)

#### [AUDIT-L01] Unqualified `gen_random_uuid()` Inside `SET search_path = ''`
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:770` (`v_claim_token uuid := gen_random_uuid();`).
- **Detail:** Works in PostgreSQL 17 because `pg_catalog` is implicitly searched for built-ins, but should be explicitly qualified as `pg_catalog.gen_random_uuid()` for consistency with all other `pg_catalog.*` calls in the migration.

#### [AUDIT-L02] `service_register_device_installation` Lacks Explicit `INSERT` Race Guard
- **Location:** `supabase/migrations/20261227020000_push_notifications_phase_3a.sql:405-429`.
- **Detail:** Two simultaneous first-time calls for the exact same `p_installation_id` both see `NOT FOUND` on `SELECT ... FOR UPDATE`, and the second hits `23505` on `INSERT`. Adding `ON CONFLICT (id) DO NOTHING` followed by re-select (or per-installation advisory lock) makes concurrent first-time registration cleanly idempotent.

---

### Informational (1)

#### [AUDIT-I01] `push_delivery_tickets` Has No Retention / Pruning Policy Yet
- Document a periodic pruning policy (e.g., delete checked tickets older than 30 days) during Phase 3B operational setup.

---

## 3. Verification of Mandatory Audit Areas B–F

### Area B — Notification Update Trigger (`enforce_notification_update_rules`)
- **Location:** Lines `164-194`.
- **Verdict:** **PASS.**
  - `SECURITY INVOKER` preserved (line `167`).
  - `SET search_path = ''` preserved (line `168`).
  - All 10 original immutable columns preserved verbatim + 3 new columns (`dispatch_attempts`, `last_dispatch_attempt_at`, `claim_token`) added (lines `172-184`).
  - `NEW.read_at := pg_catalog.now()` auto-fill preserved (lines `189-191`).
  - Trusted `service_role` RPCs (`service_claim_notification_for_dispatch`, `service_finalize_notification_dispatch`) run as `SECURITY DEFINER` (`postgres`) with `auth.role() = 'service_role'`, bypassing the client-only `IF auth.role() IN ('authenticated', 'anon')` guard cleanly without weakening client restrictions.

### Area C — Lock Acquisition Table & Concurrency Audit
| Function | Line Refs | Lock Sequence | Skips Level? | Deadlock Risk |
| --- | --- | --- | --- | --- |
| `register_my_push_token` | 266, 281 | `L2 (Token)` → `L4 (push_tokens)` | Skips L1, L3 (safe) | **None** |
| `deactivate_my_push_token` | 341, 343 | `L2 (Token)` → `L4 (push_tokens)` | Skips L1, L3 (safe) | **None** |
| `service_register_device_installation` | 405, 428 | `device_installations` row only | Disjoint table | **None** |
| `service_create_push_ownership_challenge` | 468, 473, 526 | `L1 (User)` → `L2 (Token)` → `L3 (Challenges)` | Skips L4 (safe) | **None** |
| `service_complete_push_ownership_transfer` | 631 (no lock), 641, 646, 702 | `L2 (Token)` → `L3 (Challenge FOR UPDATE)` → `L4 (push_tokens)` | Skips L1 (safe) | **None** |
| `service_claim_notification_for_dispatch` | 785 | `notifications` row only | Disjoint table | **None** |
| `service_finalize_notification_dispatch` | 849 | `notifications` row only | Disjoint table | **None** |

- **Verdict:** **PASS** — Every lock path is strictly ascending (`L1 < L2 < L3 < L4`) or operates on a disjoint table. Zero AB-BA deadlock cycles exist.

### Area D — Service RPC Authorization
- **Verdict:** **PASS.** All 5 `service_*` functions:
  - Have `SECURITY DEFINER` + `SET search_path = ''` + owner `postgres`.
  - Have `REVOKE ALL FROM PUBLIC, anon, authenticated` and `GRANT EXECUTE TO service_role`.
  - Include runtime role verification (`current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin')`).
  - Have zero callable paths from any `authenticated` or `anon` function.

### Area E — Atomic Ownership Transfer
- **Verdict:** **PASS WITH CONDITIONS (`AUDIT-M01`, `AUDIT-M02`).**
  - Single-transaction atomicity guarantees `consumed_at`, old-owner `is_active = false`, and new-owner `is_active = true` either all commit or all roll back — cannot leave token without an owner on partial failure.
  - `uq_push_tokens_active_token` enforces single active owner at the PostgreSQL engine level.
  - Requires fixing `AUDIT-M01` (revoked installation re-check) and `AUDIT-M02` (mandatory `p_installation_id`).

### Area F — Rollback Scripts
- **Tier 1 (`push_notifications_phase_3a_tier1.sql`, lines 1–30):** **PASS.** Drops only the 7 RPCs and `idx_notifications_pending_dispatch`; preserves `uq_push_tokens_active_token`, 13-column `enforce_notification_update_rules()`, and 100% of operational data.
- **Tier 2 (`push_notifications_phase_3a_tier2.sql`, lines 1–87):** **PASS.** Wrapped in `BEGIN; ... COMMIT;`, resets `'processing' -> 'pending'`, drops new tables/columns, restores exact original 10-column `enforce_notification_update_rules()`, touches zero unrelated objects.

---

## 4. Test Coverage Matrix (`push_notifications_phase_3a_security_tests.sql`)

*(Note: None of these tests have been executed yet — audit is static inspection only.)*

| Invariant | Covered in Current Script? | Gap / Required Addition |
| --- | --- | --- |
| Privilege boundaries (`has_*_privilege`) | Partial (lines 29–42) | Add actual `SET LOCAL ROLE authenticated` / `anon` invocation tests (`AUDIT-M03`). |
| Multi-device registration | Yes (lines 62–72) | OK. |
| Direct takeover blocked (`challenge_required`) | Yes (lines 74–78) | OK. |
| Installation mismatch blocked (`42501`) | Yes (lines 80–86) | OK. |
| Wrong signature increments attempts | Partial (lines 93–96) | Add 3-strike lockout test (`attempts = 3`, `CHALLENGE_LOCKED`). |
| Cross-user & replay rejected | Yes (lines 98–118) | Add expired challenge (`CHALLENGE_EXPIRED`) & revoked installation (`AUDIT-M01`). |
| Rate limit (`3/15m`) & cooldown (`60s`) | **MISSING** | Add sequential + 10-connection Node.js concurrency test. |
| `deactivate_my_push_token` + re-register | **MISSING** | Add pre-sign-out deactivation + frictionless User B registration test. |
| Failed dispatch retry & lease expiry (`>2m`) | **MISSING** | Add after fixing `AUDIT-H01` and `AUDIT-H02`. |
| Duplicate finalization blocked | **MISSING** | Add after fixing `AUDIT-H02`. |
| `push_delivery_tickets` multi-attempt insert | **MISSING** | Add after fixing `AUDIT-H03`. |
| Trigger guard + `read_at` auto-fill | Partial (lines 150–160) | Assert `read_at IS NOT NULL` after `is_read = true` update. |
| Tier-1 Rollback regression | **MISSING** | Add rolled-back verification of Tier-1 script. |

---

## 5. Final Decision

### **NOT APPROVED — BLOCKERS REMAIN**

**Blocking Corrections Required Before User Authorization to Apply Phase 3A:**
1. **`AUDIT-H01`:** Allow `service_claim_notification_for_dispatch` (and `idx_notifications_pending_dispatch`) to retry `'failed'` notifications after the 2-minute backoff while `dispatch_attempts < 3`.
2. **`AUDIT-H02`:** Add `AND push_status = 'processing'` to `service_finalize_notification_dispatch`.
3. **`AUDIT-H03`:** Add `dispatch_attempt`, `claim_token`, and partial unique indexes (`uq_push_tickets_expo_ticket_id`, `uq_push_tickets_claim_token_device`) to `public.push_delivery_tickets`.
4. **`AUDIT-M01`:** Re-verify `device_installations.revoked_at IS NULL` inside `service_complete_push_ownership_transfer`.
5. **`AUDIT-M02`:** Require non-null `p_installation_id` in `register_my_push_token`.
6. **`AUDIT-M03` + `AUDIT-L01` + `AUDIT-L02`:** Expand `push_notifications_phase_3a_security_tests.sql` with `SET LOCAL ROLE` and all missing invariants, qualify `pg_catalog.gen_random_uuid()`, and harden concurrent first-time `service_register_device_installation`.

*No files in the Phase 3A package were modified. Awaiting your explicit authorization to apply these corrections to the local Phase 3A package (still without executing on Supabase) or proceed as you direct.*
