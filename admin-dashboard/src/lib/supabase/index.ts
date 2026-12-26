/**
 * Browser-safe and shared Supabase exports.
 *
 * Note: Server-only modules (`server.ts`, `session.ts`, `proxy.ts`) are intentionally
 * imported explicitly by path (`@/lib/supabase/server`, `@/lib/supabase/session`,
 * `@/lib/supabase/proxy`) so `next/headers` is never pulled into client bundles.
 */
export { createSupabaseBrowserClient } from "./client";
export type { Database, Enums, Json, Tables, TablesInsert, TablesUpdate } from "./database.types";
export {
  getSupabaseEnvStatus,
  getSupabasePublicEnv,
  isSupabaseConfigured,
  SupabaseConfigError,
  type SupabaseEnvStatus,
  type SupabasePublicEnv,
} from "./env";
export {
  normalizeSupabaseError,
  type NormalizedSupabaseError,
  type SupabaseErrorCategory,
  type SupabaseResult,
} from "./errors";
