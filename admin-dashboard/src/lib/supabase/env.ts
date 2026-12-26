export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

export interface SupabaseEnvStatus {
  configured: boolean;
  missingVars: Array<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_ANON_KEY">;
  errorMessage: string | null;
}

export class SupabaseConfigError extends Error {
  readonly code = "SUPABASE_CONFIG_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

function isServiceRoleJwt(key: string): boolean {
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded =
      typeof Buffer !== "undefined" ? Buffer.from(base64, "base64").toString("utf8") : atob(base64);
    const payload = JSON.parse(decoded) as { role?: unknown };
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

function assertPublicSafeKey(key: string): void {
  if (key.startsWith("sb_secret_") || isServiceRoleJwt(key)) {
    throw new SupabaseConfigError(
      "Security violation: Privileged Supabase secret/service_role keys must never be used in NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
}

export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const missingVars: SupabaseEnvStatus["missingVars"] = [];

  if (!url) missingVars.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!anonKey) missingVars.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");

  if (missingVars.length > 0) {
    return {
      configured: false,
      missingVars,
      errorMessage: `Missing required environment variable(s): ${missingVars.join(", ")}`,
    };
  }

  if (!url.startsWith("https://")) {
    return {
      configured: false,
      missingVars: [],
      errorMessage: "NEXT_PUBLIC_SUPABASE_URL must use HTTPS.",
    };
  }

  try {
    assertPublicSafeKey(anonKey);
  } catch (err) {
    return {
      configured: false,
      missingVars: [],
      errorMessage: err instanceof Error ? err.message : "Invalid Supabase public key.",
    };
  }

  return {
    configured: true,
    missingVars: [],
    errorMessage: null,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnvStatus().configured;
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const status = getSupabaseEnvStatus();
  if (!status.configured) {
    throw new SupabaseConfigError(
      status.errorMessage ??
        "Supabase environment is not configured. Copy .env.example to .env.local."
    );
  }

  return {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim(),
    anonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  };
}
