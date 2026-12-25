import { AuthLoadingScreen } from '@/features/auth';

/**
 * Landing route for bidal://auth/reset-password (Password Recovery).
 * AuthProvider processes the recovery link and redirects to /(auth)/reset-password.
 */
export default function AuthResetPasswordCallbackRoute() {
  return <AuthLoadingScreen />;
}
