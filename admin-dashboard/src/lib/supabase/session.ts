import type { User } from "@supabase/supabase-js";

import { isSupabaseConfigured } from "./env";
import { normalizeSupabaseError, type SupabaseResult } from "./errors";
import { createSupabaseServerClient } from "./server";

export interface ServerAuthSessionState {
  configured: boolean;
  user: User | null;
}

/**
 * Verifies the current SSR session directly against Supabase Auth (`auth.getUser()`).
 *
 * Security note:
 * - Always uses `auth.getUser()` instead of trusting cookie-only `getSession()`.
 * - Being an authenticated Supabase user does NOT prove admin authorization.
 *   Admin role verification must be enforced separately via server-side RBAC.
 * - Never logs access tokens or refresh tokens.
 */
export async function getVerifiedServerUser(): Promise<SupabaseResult<ServerAuthSessionState>> {
  if (!isSupabaseConfigured()) {
    return {
      ok: true,
      data: {
        configured: false,
        user: null,
      },
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();

    if (error) {
      // Missing session is a normal unauthenticated state, not a server fault
      if (error.status === 400 || error.status === 401) {
        return {
          ok: true,
          data: {
            configured: true,
            user: null,
          },
        };
      }
      return {
        ok: false,
        error: normalizeSupabaseError(error),
      };
    }

    return {
      ok: true,
      data: {
        configured: true,
        user: data.user ?? null,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: normalizeSupabaseError(err),
    };
  }
}

/**
 * Terminates only the local SSR session (`scope: "local"`).
 */
export async function signOutServerSessionLocal(): Promise<SupabaseResult<null>> {
  if (!isSupabaseConfigured()) {
    return { ok: true, data: null };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      return {
        ok: false,
        error: normalizeSupabaseError(error),
      };
    }
    return { ok: true, data: null };
  } catch (err) {
    return {
      ok: false,
      error: normalizeSupabaseError(err),
    };
  }
}
