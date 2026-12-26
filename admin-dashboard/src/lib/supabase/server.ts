import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getSupabasePublicEnv } from "./env";

/**
 * Server-side Supabase client for Server Components, Server Actions, and Route Handlers.
 * Reads and persists cookie-based sessions securely on the server without bypassing RLS.
 */
export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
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
          // Called from a Server Component where cookie mutation is not permitted.
          // Session refresh cookies are persisted by src/proxy.ts instead.
        }
      },
    },
  });
}
