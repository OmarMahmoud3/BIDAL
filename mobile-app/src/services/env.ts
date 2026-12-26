interface PublicEnv {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

function getRequiredPublicEnv(value: string | undefined, name: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error(
      `Missing required environment variable: ${name}. Check your .env file against .env.example.`
    );
  }
  return trimmed;
}

function assertNotSecretKey(key: string): void {
  if (key.startsWith('sb_secret_')) {
    throw new Error(
      'Security error: A Supabase secret key must never be used in the mobile client.'
    );
  }
}

export function getPublicEnv(): PublicEnv {
  const supabaseUrl = getRequiredPublicEnv(
    process.env.EXPO_PUBLIC_SUPABASE_URL,
    'EXPO_PUBLIC_SUPABASE_URL'
  );
  const supabasePublishableKey = getRequiredPublicEnv(
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
  );

  if (!supabaseUrl.startsWith('https://')) {
    throw new Error('EXPO_PUBLIC_SUPABASE_URL must use HTTPS.');
  }

  assertNotSecretKey(supabasePublishableKey);

  return {
    supabaseUrl,
    supabasePublishableKey,
  };
}
