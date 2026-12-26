import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  buildLoginRedirectUrl,
  hasSupabaseAuthCookie,
  sanitizeRedirectPath,
} from "@/features/auth/utils/redirect";

import type { Database } from "./database.types";
import { getSupabasePublicEnv, isSupabaseConfigured } from "./env";

const PUBLIC_PATHS = ["/login", "/api/health"];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((publicPath) => {
    return pathname === publicPath || pathname.startsWith(`${publicPath}/`);
  });
}

function clearStaleSupabaseCookies(request: NextRequest, response: NextResponse): void {
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-") && cookie.name.includes("auth-token")) {
      response.cookies.set(cookie.name, "", {
        maxAge: 0,
        path: "/",
      });
    }
  }
}

/**
 * Refreshes the typed Supabase SSR cookie session and enforces server-side
 * authentication on protected dashboard routes.
 *
 * Security:
 * - Runs via Next.js 16 `src/proxy.ts`.
 * - Verifies session with `auth.getUser()` without logging tokens.
 * - Prevents open redirects and redirect loops.
 * - Clears stale cookies when an expired/invalid session is detected.
 * - Does NOT grant admin privileges based solely on authentication.
 */
export async function updateSupabaseSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { pathname, search } = request.nextUrl;
  const publicRoute = isPublicPath(pathname);

  if (!isSupabaseConfigured()) {
    if (publicRoute) {
      return supabaseResponse;
    }

    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Supabase environment is not configured." },
        { status: 503 }
      );
    }

    const redirectPath = buildLoginRedirectUrl("config_missing", `${pathname}${search}`);
    return NextResponse.redirect(new URL(redirectPath, request.url));
  }

  const { url, anonKey } = getSupabasePublicEnv();
  const hadAuthCookie = hasSupabaseAuthCookie(request.cookies.getAll());

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        supabaseResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect already-authenticated users away from GET /login to a safe internal target
  if (pathname === "/login" && request.method === "GET" && user) {
    const safeNext = sanitizeRedirectPath(request.nextUrl.searchParams.get("next"), "/");
    const redirectResponse = NextResponse.redirect(new URL(safeNext, request.url));
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    return redirectResponse;
  }

  // Enforce authentication on all non-public routes
  if (!publicRoute && !user) {
    if (pathname.startsWith("/api/")) {
      const unauthorizedResponse = NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
      if (hadAuthCookie) {
        clearStaleSupabaseCookies(request, unauthorizedResponse);
      }
      return unauthorizedResponse;
    }

    const reason = hadAuthCookie ? "session_expired" : "auth_required";
    const loginPath = buildLoginRedirectUrl(reason, `${pathname}${search}`);
    const redirectResponse = NextResponse.redirect(new URL(loginPath, request.url));

    if (hadAuthCookie) {
      clearStaleSupabaseCookies(request, redirectResponse);
    }

    return redirectResponse;
  }

  return supabaseResponse;
}
