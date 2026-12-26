export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

function assertNotSecretKey(key: string): void {
  if (key.startsWith("sb_secret_")) {
    throw new Error(
      "Security violation: Supabase secret/service_role keys must never be exposed in NEXT_PUBLIC_SUPABASE_ANON_KEY."
    );
  }
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && anonKey);
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local and configure your Supabase project values."
    );
  }

  if (!url.startsWith("https://")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL must use HTTPS.");
  }

  assertNotSecretKey(anonKey);

  return { url, anonKey };
}
