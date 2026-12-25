import type { Session, User } from '@supabase/supabase-js';

import type { Tables } from '@/types';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type UserProfile = Tables<'profiles'>;

export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface AuthServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  errorMessage?: string;
  requiresEmailVerification?: boolean;
  cancelled?: boolean;
}

export type AuthCallbackKind =
  | 'recovery'
  | 'verification'
  | 'oauth'
  | 'error'
  | 'ignored';

export interface AuthCallbackResult {
  ok: boolean;
  kind: AuthCallbackKind;
  errorMessage?: string;
}

export interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isPasswordRecovery: boolean;
  sessionExpiredNotice: boolean;
  authLinkError: string | null;
  clearPasswordRecovery: () => void;
  clearSessionExpiredNotice: () => void;
  clearAuthLinkError: () => void;
  refreshProfile: () => Promise<void>;
  handleAuthUrl: (url: string) => Promise<AuthCallbackResult>;
  signOut: () => Promise<AuthServiceResult>;
}
