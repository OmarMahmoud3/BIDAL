import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import type { Database } from "./database.types";
import { getSupabasePublicEnv } from "./env";

/**
 * Typed server-side Supabase client for Server Components, Server Actions, and Route Handlers.
 * - Reads and persists HTTP-only SSR cookies via Next.js `cookies()`.
 * - Preserves PostgreSQL RLS boundaries (never uses service_role).
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database>> {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a read-only Server Component context where cookie mutation
          // is disallowed; cookie persistence is handled by src/proxy.ts instead.
        }
      },
    },
  });
}
