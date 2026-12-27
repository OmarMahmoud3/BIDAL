import type { EmailOtpType, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { deactivateCurrentDevicePushToken } from '@/features/notifications/services/notificationsService';
import { supabase } from '@/services';

import type {
  AuthCallbackResult,
  AuthServiceResult,
  SignInInput,
  SignUpInput,
  UserProfile,
} from '../types';
import {
  getAuthRedirectUri,
  getAuthRuntimeInfo,
  parseAuthCallbackUrl,
} from '../utils/deepLink';
import {
  logAuthDiagnostic,
  sanitizeUriForLogs,
} from '../utils/diagnostics';
import {
  isEmailNotConfirmedError,
  mapAuthErrorToArabic,
  mapAuthLinkErrorToArabic,
} from '../utils/errorMessages';
import { normalizeEmail } from '../utils/validation';

WebBrowser.maybeCompleteAuthSession();

// Shared in-memory deduplication locks so WebBrowser.openAuthSessionAsync
// and Linking.addEventListener('url') never consume the same single-use PKCE code twice.
const inFlightCallbacks = new Map<string, Promise<AuthCallbackResult>>();
const completedCallbackKeys = new Set<string>();

function getCallbackDedupeKey(url: string): string {
  const parsed = parseAuthCallbackUrl(url);
  if (parsed.code) return `pkce:${parsed.code}`;
  if (parsed.tokenHash) return `otp:${parsed.type ?? 'unknown'}:${parsed.tokenHash}`;
  if (parsed.accessToken) return `fragment:${parsed.accessToken.slice(0, 16)}`;
  return `url:${url}`;
}

function getErrorMeta(error: unknown): {
  errorCode: string | null;
  httpStatus: number | null;
} {
  if (!error || typeof error !== 'object') {
    return { errorCode: null, httpStatus: null };
  }
  const errObj = error as { code?: unknown; status?: unknown };
  return {
    errorCode: typeof errObj.code === 'string' ? errObj.code : null,
    httpStatus: typeof errObj.status === 'number' ? errObj.status : null,
  };
}

function resolveSafeFullName(user: User): string {
  const candidates = [
    user.user_metadata?.full_name,
    user.user_metadata?.name,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (trimmed.length >= 2 && trimmed.length <= 100) {
        return trimmed;
      }
    }
  }

  const emailPrefix = (user.email ?? '').split('@')[0]?.trim() ?? '';
  if (emailPrefix.length >= 2) {
    return emailPrefix.slice(0, 100);
  }

  return 'طالب بِدَال';
}

/**
 * Ensures the authenticated user has a corresponding row in public.profiles.
 * - Derives identity strictly from the verified Supabase Auth user (RLS enforced).
 * - Idempotent: NEVER overwrites existing user-edited profile fields.
 */
export async function ensureUserProfile(
  user: User
): Promise<UserProfile | null> {
  const { data: existing, error: fetchError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (fetchError) {
    logAuthDiagnostic('profile.fetch.error', getErrorMeta(fetchError));
    return null;
  }

  if (existing) {
    logAuthDiagnostic('profile.sync.existing');
    return existing;
  }

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({
      id: user.id,
      full_name: resolveSafeFullName(user),
    })
    .select('*')
    .single();

  if (insertError) {
    logAuthDiagnostic('profile.insert.retry', getErrorMeta(insertError));
    const { data: retryExisting } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    return retryExisting ?? null;
  }

  logAuthDiagnostic('profile.sync.created');
  return created;
}

export async function signUpWithEmail(
  input: SignUpInput
): Promise<AuthServiceResult<{ email: string }>> {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();
  const redirectTo = getAuthRedirectUri('auth/callback');

  logAuthDiagnostic('signup.start', {
    redirectBase: sanitizeUriForLogs(redirectTo),
  });

  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        full_name: fullName,
      },
    },
  });

  if (error) {
    logAuthDiagnostic('signup.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }

  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    logAuthDiagnostic('signup.duplicate_email');
    return {
      ok: false,
      errorMessage:
        'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول مباشرة.',
    };
  }

  const requiresEmailVerification = !data.session;
  logAuthDiagnostic('signup.success', { requiresEmailVerification });

  return {
    ok: true,
    data: { email },
    requiresEmailVerification,
  };
}

export async function signInWithEmail(
  input: SignInInput
): Promise<AuthServiceResult> {
  const email = normalizeEmail(input.email);

  logAuthDiagnostic('signin.email.start');

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: input.password,
  });

  if (error) {
    logAuthDiagnostic('signin.email.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
      requiresEmailVerification: isEmailNotConfirmedError(error),
    };
  }

  logAuthDiagnostic('signin.email.success');
  return { ok: true };
}

export async function signInWithGoogle(): Promise<AuthServiceResult> {
  const runtime = getAuthRuntimeInfo();
  const redirectTo = getAuthRedirectUri('auth/callback');

  logAuthDiagnostic('oauth.google.start', {
    executionEnvironment: runtime.executionEnvironment,
    isExpoGo: runtime.isExpoGo,
    configuredScheme: runtime.configuredScheme,
    redirectBase: sanitizeUriForLogs(redirectTo),
  });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error || !data?.url) {
    logAuthDiagnostic('oauth.google.init_error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }

  let warmedUpAndroid = false;

  try {
    if (Platform.OS === 'android') {
      await WebBrowser.warmUpAsync().catch(() => undefined);
      warmedUpAndroid = true;
    }

    logAuthDiagnostic('oauth.google.browser_open', {
      redirectBase: sanitizeUriForLogs(redirectTo),
    });

    const browserResult = await WebBrowser.openAuthSessionAsync(
      data.url,
      redirectTo
    );

    logAuthDiagnostic('oauth.google.browser_result', {
      resultType: browserResult.type,
      hasReturnUrl: browserResult.type === 'success' && Boolean(browserResult.url),
    });

    if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
      return {
        ok: false,
        cancelled: true,
      };
    }

    if (browserResult.type !== 'success' || !browserResult.url) {
      return {
        ok: false,
        errorMessage: 'لم تكتمل عملية تسجيل الدخول عبر Google. حاول مرة أخرى.',
      };
    }

    const callbackResult = await processAuthCallbackUrl(browserResult.url);
    if (!callbackResult.ok) {
      return {
        ok: false,
        errorMessage:
          callbackResult.errorMessage ??
          'تعذر إتمام تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.',
      };
    }

    return { ok: true };
  } catch (err) {
    logAuthDiagnostic('oauth.google.exception', getErrorMeta(err));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(
        err instanceof Error ? err : undefined
      ),
    };
  } finally {
    if (warmedUpAndroid) {
      await WebBrowser.coolDownAsync().catch(() => undefined);
    }
  }
}

export async function signOutUser(): Promise<AuthServiceResult> {
  logAuthDiagnostic('signout.start');
  // Deactivate current device push token BEFORE clearing JWT so the next account
  // signing into this device can register cleanly without stale token cross-delivery.
  await deactivateCurrentDevicePushToken();
  const { error } = await supabase.auth.signOut();
  if (error) {
    logAuthDiagnostic('signout.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }
  logAuthDiagnostic('signout.success');
  return { ok: true };
}

/**
 * Terminates only the local device session (scope: 'local').
 * Used when cancelling or completing password recovery so other active devices
 * are not unexpectedly signed out while guaranteeing zero local session remains.
 */
export async function signOutLocal(): Promise<AuthServiceResult> {
  logAuthDiagnostic('signout.local.start');
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) {
    logAuthDiagnostic('signout.local.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }
  logAuthDiagnostic('signout.local.success');
  return { ok: true };
}

export async function sendPasswordResetEmail(
  email: string
): Promise<AuthServiceResult> {
  const normalized = normalizeEmail(email);
  const redirectTo = getAuthRedirectUri('auth/reset-password');

  logAuthDiagnostic('recovery.request.start', {
    redirectBase: sanitizeUriForLogs(redirectTo),
  });

  const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
    redirectTo,
  });

  if (error) {
    logAuthDiagnostic('recovery.request.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }

  logAuthDiagnostic('recovery.request.success');
  return { ok: true };
}

export async function updateUserPassword(
  newPassword: string
): Promise<AuthServiceResult> {
  logAuthDiagnostic('recovery.update_password.start');
  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    logAuthDiagnostic('recovery.update_password.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }

  logAuthDiagnostic('recovery.update_password.success');
  return { ok: true };
}

export async function resendVerificationEmail(
  email: string
): Promise<AuthServiceResult> {
  const normalized = normalizeEmail(email);
  const redirectTo = getAuthRedirectUri('auth/callback');

  logAuthDiagnostic('verification.resend.start', {
    redirectBase: sanitizeUriForLogs(redirectTo),
  });

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: normalized,
    options: {
      emailRedirectTo: redirectTo,
    },
  });

  if (error) {
    logAuthDiagnostic('verification.resend.error', getErrorMeta(error));
    return {
      ok: false,
      errorMessage: mapAuthErrorToArabic(error),
    };
  }

  logAuthDiagnostic('verification.resend.success');
  return { ok: true };
}

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'recovery',
  'email',
  'invite',
  'magiclink',
  'email_change',
]);

async function executeAuthCallbackUrl(url: string): Promise<AuthCallbackResult> {
  const parsed = parseAuthCallbackUrl(url);

  if (!parsed.isAuthUrl) {
    return { ok: true, kind: 'ignored' };
  }

  logAuthDiagnostic('callback.received', {
    uriBase: sanitizeUriForLogs(url),
    isRecoveryPath: parsed.isRecoveryPath,
    hasAuthCode: Boolean(parsed.code),
    hasOtpHash: Boolean(parsed.tokenHash),
    hasFragmentTokens: Boolean(parsed.accessToken && parsed.refreshToken),
    hasErrorParam: Boolean(parsed.error || parsed.errorCode),
  });

  if (parsed.error || parsed.errorCode) {
    logAuthDiagnostic('callback.provider_error', {
      errorCode: parsed.errorCode ?? parsed.error,
    });
    return {
      ok: false,
      kind: 'error',
      errorMessage: mapAuthLinkErrorToArabic(
        parsed.error,
        parsed.errorCode,
        parsed.errorDescription
      ),
    };
  }

  // 1. PKCE authorization code exchange (Google OAuth, recovery, verification)
  if (parsed.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
    if (error) {
      logAuthDiagnostic('callback.pkce_exchange.error', getErrorMeta(error));
      return {
        ok: false,
        kind: 'error',
        errorMessage: mapAuthErrorToArabic(error),
      };
    }

    logAuthDiagnostic('callback.pkce_exchange.success', {
      isRecoveryPath: parsed.isRecoveryPath,
    });

    return {
      ok: true,
      kind: parsed.isRecoveryPath ? 'recovery' : 'oauth',
    };
  }

  // 2. Token-hash OTP verification (email confirmation / password recovery links)
  if (parsed.tokenHash && parsed.type) {
    const otpType = parsed.type as EmailOtpType;
    if (!VALID_OTP_TYPES.has(otpType)) {
      logAuthDiagnostic('callback.otp.invalid_type', { otpType: parsed.type });
      return {
        ok: false,
        kind: 'error',
        errorMessage: 'نوع رابط التحقق غير صالح. يرجى طلب رابط جديد.',
      };
    }

    const { error } = await supabase.auth.verifyOtp({
      token_hash: parsed.tokenHash,
      type: otpType,
    });

    if (error) {
      logAuthDiagnostic('callback.otp.error', getErrorMeta(error));
      return {
        ok: false,
        kind: 'error',
        errorMessage: mapAuthErrorToArabic(error),
      };
    }

    logAuthDiagnostic('callback.otp.success', { otpType });

    return {
      ok: true,
      kind: otpType === 'recovery' ? 'recovery' : 'verification',
    };
  }

  // 3. Fragment session fallback (implicit recovery / email confirmation links)
  if (parsed.accessToken && parsed.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken,
    });

    if (error) {
      logAuthDiagnostic('callback.fragment_session.error', getErrorMeta(error));
      return {
        ok: false,
        kind: 'error',
        errorMessage: mapAuthErrorToArabic(error),
      };
    }

    logAuthDiagnostic('callback.fragment_session.success', {
      isRecoveryPath: parsed.isRecoveryPath,
    });

    return {
      ok: true,
      kind: parsed.isRecoveryPath ? 'recovery' : 'verification',
    };
  }

  // 4. Auth callback URL with no valid token/code (malformed or truncated link)
  logAuthDiagnostic('callback.malformed');
  return {
    ok: false,
    kind: 'error',
    errorMessage:
      'الرابط غير مكتمل أو غير صالح. يرجى طلب رابط جديد والمحاولة مرة أخرى.',
  };
}

/**
 * Deduplicated entry point for processing an incoming auth deep link.
 * Prevents concurrent or duplicate consumption of single-use PKCE codes
 * when both WebBrowser.openAuthSessionAsync and Linking receive the same URL.
 */
export async function processAuthCallbackUrl(
  url: string
): Promise<AuthCallbackResult> {
  const parsed = parseAuthCallbackUrl(url);
  if (!parsed.isAuthUrl) {
    return { ok: true, kind: 'ignored' };
  }

  const key = getCallbackDedupeKey(url);

  if (completedCallbackKeys.has(key)) {
    logAuthDiagnostic('callback.deduped_already_completed');
    return { ok: true, kind: 'ignored' };
  }

  const existingPromise = inFlightCallbacks.get(key);
  if (existingPromise) {
    logAuthDiagnostic('callback.deduped_in_flight');
    return existingPromise;
  }

  const promise = executeAuthCallbackUrl(url)
    .then((result) => {
      if (result.ok && result.kind !== 'ignored') {
        completedCallbackKeys.add(key);
      }
      return result;
    })
    .finally(() => {
      inFlightCallbacks.delete(key);
    });

  inFlightCallbacks.set(key, promise);
  return promise;
}
