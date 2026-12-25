import { AuthLoadingScreen } from '@/features/auth';

/**
 * Landing route for bidal://auth/callback (Google OAuth & Email Verification).
 * AuthProvider processes the deep link URL and redirects automatically.
 */
export default function AuthCallbackRoute() {
  return <AuthLoadingScreen />;
}
