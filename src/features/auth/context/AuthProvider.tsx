import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { supabase } from '@/services';

import {
  ensureUserProfile,
  processAuthCallbackUrl,
  signOutLocal,
  signOutUser,
} from '../services/authService';
import type {
  AuthCallbackResult,
  AuthContextValue,
  AuthServiceResult,
  AuthStatus,
  PasswordRecoveryState,
  UserProfile,
} from '../types';
import { parseAuthCallbackUrl } from '../utils/deepLink';
import { logAuthDiagnostic } from '../utils/diagnostics';
import {
  clearPendingPasswordRecovery,
  markPendingPasswordRecovery,
  readPendingPasswordRecovery,
} from '../utils/recoveryStorage';

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [passwordRecoveryState, setPasswordRecoveryState] =
    useState<PasswordRecoveryState>('idle');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [authLinkError, setAuthLinkError] = useState<string | null>(null);

  const isManualSignOutRef = useRef(false);
  const hadActiveSessionRef = useRef(false);
  const initializedRef = useRef(false);
  const pendingRecoveryRef = useRef(false);
  const pendingRecoveryUserIdRef = useRef<string | null>(null);
  const inFlightProfileUserIdRef = useRef<string | null>(null);
  const autoRefreshRunningRef = useRef(false);

  const isPasswordRecovery =
    status === 'password_recovery' || passwordRecoveryState === 'pending';

  const enterPendingRecovery = useCallback(
    async (userId: string | null = null) => {
      pendingRecoveryRef.current = true;
      if (userId) {
        pendingRecoveryUserIdRef.current = userId;
      }
      setPasswordRecoveryState('pending');
      setStatus('password_recovery');
      await markPendingPasswordRecovery(
        userId ?? pendingRecoveryUserIdRef.current
      );
    },
    []
  );

  const handleAuthUrl = useCallback(
    async (url: string): Promise<AuthCallbackResult> => {
      if (!url) {
        return { ok: true, kind: 'ignored' };
      }

      const parsed = parseAuthCallbackUrl(url);
      if (!parsed.isAuthUrl) {
        return { ok: true, kind: 'ignored' };
      }

      setAuthLinkError(null);

      // CRITICAL: Lock into password_recovery state BEFORE exchanging PKCE code / OTP
      // so a SIGNED_IN event emitted during exchange can NEVER promote the recovery
      // session to normal 'authenticated' navigation.
      if (parsed.isRecoveryPath) {
        await enterPendingRecovery(null);
      }

      // Deduplication is centrally enforced inside processAuthCallbackUrl()
      const result = await processAuthCallbackUrl(url);
      if (!result.ok) {
        setAuthLinkError(
          result.errorMessage ?? 'الرابط غير صالح أو منتهي الصلاحية.'
        );
        if (parsed.isRecoveryPath) {
          // Keep user on Reset Password screen to display the error and action buttons.
          // If no recovery session exists, clear persisted marker so app restart goes to Login.
          const { data } = await supabase.auth.getSession();
          if (!data.session?.user) {
            pendingRecoveryRef.current = false;
            pendingRecoveryUserIdRef.current = null;
            await clearPendingPasswordRecovery();
          }
          setPasswordRecoveryState('pending');
          setStatus('password_recovery');
        }
        return result;
      }

      if (result.kind === 'recovery') {
        const { data } = await supabase.auth.getSession();
        const recoveryUserId = data.session?.user?.id ?? null;
        if (data.session) {
          setSession(data.session);
        }
        await enterPendingRecovery(recoveryUserId);
      } else if (parsed.isRecoveryPath && result.kind === 'ignored') {
        const { data } = await supabase.auth.getSession();
        if (!data.session?.user) {
          pendingRecoveryRef.current = false;
          pendingRecoveryUserIdRef.current = null;
          await clearPendingPasswordRecovery();
          setAuthLinkError(
            'تم استخدام رابط استعادة كلمة المرور هذا بالفعل. يرجى طلب رابط جديد.'
          );
          setPasswordRecoveryState('pending');
          setStatus('password_recovery');
        }
      }

      return result;
    },
    [enterPendingRecovery]
  );

  // 1. Single coordinated session bootstrap + deadlock-free onAuthStateChange listener
  // IMPORTANT: Never call Supabase network methods synchronously inside onAuthStateChange.
  useEffect(() => {
    let isMounted = true;

    // Read persisted pending-recovery marker ONCE before finalizing initial auth status.
    const recoveryMarkerPromise = readPendingPasswordRecovery().then(
      (marker) => {
        if (marker?.pending) {
          pendingRecoveryRef.current = true;
          pendingRecoveryUserIdRef.current = marker.userId;
        }
        return marker;
      }
    );

    const resolveInitialSession = async (nextSession: Session | null) => {
      const marker = await recoveryMarkerPromise;
      if (!isMounted) return;

      initializedRef.current = true;

      if (nextSession?.user) {
        const matchesPendingRecovery =
          pendingRecoveryRef.current ||
          Boolean(
            marker?.pending &&
              (marker.userId === null || marker.userId === nextSession.user.id)
          );

        if (matchesPendingRecovery) {
          pendingRecoveryRef.current = true;
          pendingRecoveryUserIdRef.current = nextSession.user.id;
          void markPendingPasswordRecovery(nextSession.user.id);
          setSession(nextSession);
          setProfile(null);
          setPasswordRecoveryState('pending');
          setStatus('password_recovery');
          logAuthDiagnostic('auth.initial_session.recovery_restored');
          return;
        }

        hadActiveSessionRef.current = true;
        setSession(nextSession);
        setPasswordRecoveryState('idle');
        setStatus('authenticated');
        return;
      }

      // No active session in storage — clear any stale recovery marker unless we
      // are actively displaying a recovery link error in this session.
      if (!pendingRecoveryRef.current) {
        void clearPendingPasswordRecovery();
        setSession(null);
        setProfile(null);
        setPasswordRecoveryState('idle');
        setStatus('unauthenticated');
      } else {
        setSession(null);
        setProfile(null);
      }
    };

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!isMounted) return;

        logAuthDiagnostic('auth.state_change', {
          event,
          hasSession: Boolean(nextSession?.user),
          pendingRecovery: pendingRecoveryRef.current,
        });

        if (event === 'INITIAL_SESSION') {
          void resolveInitialSession(nextSession);
          return;
        }

        if (event === 'PASSWORD_RECOVERY') {
          pendingRecoveryRef.current = true;
          const recoveryUserId = nextSession?.user?.id ?? null;
          pendingRecoveryUserIdRef.current = recoveryUserId;
          void markPendingPasswordRecovery(recoveryUserId);

          setSession(nextSession ?? null);
          setProfile(null);
          setPasswordRecoveryState('pending');
          setStatus('password_recovery');
          return;
        }

        if (event === 'SIGNED_OUT') {
          const wasRecovery = pendingRecoveryRef.current;
          const expiredUnexpectedly =
            hadActiveSessionRef.current &&
            !isManualSignOutRef.current &&
            !wasRecovery;

          hadActiveSessionRef.current = false;
          isManualSignOutRef.current = false;
          pendingRecoveryRef.current = false;
          pendingRecoveryUserIdRef.current = null;
          void clearPendingPasswordRecovery();

          setSession(null);
          setProfile(null);
          setPasswordRecoveryState((prev) =>
            prev === 'completed' || prev === 'cancelled' ? prev : 'idle'
          );
          setStatus('unauthenticated');

          if (expiredUnexpectedly) {
            setSessionExpiredNotice(true);
          }
          return;
        }

        if (
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED'
        ) {
          if (!nextSession?.user) {
            return;
          }

          // CRITICAL: Never promote a pending password recovery session to
          // 'authenticated' on SIGNED_IN / TOKEN_REFRESHED / USER_UPDATED.
          if (pendingRecoveryRef.current) {
            pendingRecoveryUserIdRef.current = nextSession.user.id;
            void markPendingPasswordRecovery(nextSession.user.id);
            setSession(nextSession);
            setProfile(null);
            setPasswordRecoveryState('pending');
            setStatus('password_recovery');
            return;
          }

          hadActiveSessionRef.current = true;
          setSession(nextSession);
          setPasswordRecoveryState('idle');
          setStatus('authenticated');
          setSessionExpiredNotice(false);
        }
      }
    );

    // Fallback bootstrap in case INITIAL_SESSION fails or stored token is corrupted
    const verifyInitialSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!isMounted) return;

        if (error) {
          isManualSignOutRef.current = true;
          await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
          pendingRecoveryRef.current = false;
          pendingRecoveryUserIdRef.current = null;
          await clearPendingPasswordRecovery();
          initializedRef.current = true;
          setSession(null);
          setProfile(null);
          setPasswordRecoveryState('idle');
          setStatus('unauthenticated');
          setSessionExpiredNotice(true);
          return;
        }

        if (!initializedRef.current) {
          await resolveInitialSession(data.session ?? null);
        }
      } catch {
        if (!isMounted || initializedRef.current) return;
        initializedRef.current = true;
        setSession(null);
        setProfile(null);
        setStatus('unauthenticated');
      }
    };

    void verifyInitialSession();

    return () => {
      isMounted = false;
      authSubscription.subscription.unsubscribe();
    };
  }, []);

  // 2. Idempotent profile synchronization ONLY for normal authenticated sessions
  // (never runs during password_recovery so recovery sessions cannot trigger app sync)
  const authenticatedUser =
    status === 'authenticated' ? (session?.user ?? null) : null;

  useEffect(() => {
    let isMounted = true;

    if (!authenticatedUser) {
      inFlightProfileUserIdRef.current = null;
      return;
    }

    if (inFlightProfileUserIdRef.current === authenticatedUser.id) {
      return;
    }

    inFlightProfileUserIdRef.current = authenticatedUser.id;

    const sync = async () => {
      try {
        const ensured = await ensureUserProfile(authenticatedUser);
        if (isMounted) {
          setProfile(ensured);
        }
      } finally {
        if (inFlightProfileUserIdRef.current === authenticatedUser.id) {
          inFlightProfileUserIdRef.current = null;
        }
      }
    };

    void sync();

    return () => {
      isMounted = false;
    };
  }, [authenticatedUser]);

  // 3. Deep-link listener for Email Verification, Password Recovery, and OAuth callbacks
  useEffect(() => {
    const checkInitialUrl = async () => {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        await handleAuthUrl(initialUrl);
      }
    };

    void checkInitialUrl();

    const urlSubscription = Linking.addEventListener('url', ({ url }) => {
      void handleAuthUrl(url);
    });

    return () => {
      urlSubscription.remove();
    };
  }, [handleAuthUrl]);

  // 4. Deduplicated AppState auto-refresh lifecycle
  useEffect(() => {
    const startRefreshIfNeeded = () => {
      if (!autoRefreshRunningRef.current) {
        autoRefreshRunningRef.current = true;
        void supabase.auth.startAutoRefresh();
      }
    };

    const stopRefreshIfNeeded = () => {
      if (autoRefreshRunningRef.current) {
        autoRefreshRunningRef.current = false;
        void supabase.auth.stopAutoRefresh();
      }
    };

    if (AppState.currentState === 'active') {
      startRefreshIfNeeded();
    }

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        startRefreshIfNeeded();
      } else {
        stopRefreshIfNeeded();
      }
    };

    const subscription = AppState.addEventListener(
      'change',
      handleAppStateChange
    );

    return () => {
      subscription.remove();
      stopRefreshIfNeeded();
    };
  }, []);

  /**
   * Cancels a pending password recovery flow safely:
   * 1. Terminates the local Supabase recovery session (`scope: 'local'`).
   * 2. Waits for sign-out to succeed before clearing recovery state.
   * 3. If sign-out fails, keeps recovery state locked and returns an actionable error.
   */
  const cancelPasswordRecovery = useCallback(async (): Promise<AuthServiceResult> => {
    logAuthDiagnostic('recovery.cancel.start');
    isManualSignOutRef.current = true;

    const result = await signOutLocal();
    if (!result.ok) {
      isManualSignOutRef.current = false;
      logAuthDiagnostic('recovery.cancel.failed');
      return {
        ok: false,
        errorMessage:
          result.errorMessage ??
          'تعذر إنهاء جلسة الاستعادة حاليًا. يرجى المحاولة مرة أخرى.',
      };
    }

    pendingRecoveryRef.current = false;
    pendingRecoveryUserIdRef.current = null;
    await clearPendingPasswordRecovery();

    hadActiveSessionRef.current = false;
    setSession(null);
    setProfile(null);
    setAuthLinkError(null);
    setPasswordRecoveryState('cancelled');
    setStatus('unauthenticated');

    logAuthDiagnostic('recovery.cancel.success');
    return { ok: true };
  }, []);

  /**
   * Finalizes a successful password reset:
   * - Clears persisted pending recovery state so it cannot survive restarts.
   * - Terminates the temporary recovery session locally (`scope: 'local'`)
   *   so the user authenticates cleanly with their newly set password.
   */
  const completePasswordRecovery = useCallback(async (): Promise<AuthServiceResult> => {
    logAuthDiagnostic('recovery.complete.start');
    pendingRecoveryRef.current = false;
    pendingRecoveryUserIdRef.current = null;
    await clearPendingPasswordRecovery();

    isManualSignOutRef.current = true;
    const result = await signOutLocal();
    if (!result.ok) {
      isManualSignOutRef.current = false;
      logAuthDiagnostic('recovery.complete.signout_warning');
    }

    hadActiveSessionRef.current = false;
    setSession(null);
    setProfile(null);
    setAuthLinkError(null);
    setPasswordRecoveryState('completed');
    setStatus('unauthenticated');

    logAuthDiagnostic('recovery.complete.success');
    return { ok: true };
  }, []);

  const clearSessionExpiredNotice = useCallback(() => {
    setSessionExpiredNotice(false);
  }, []);

  const clearAuthLinkError = useCallback(() => {
    setAuthLinkError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!authenticatedUser) {
      setProfile(null);
      return;
    }
    const ensured = await ensureUserProfile(authenticatedUser);
    setProfile(ensured);
  }, [authenticatedUser]);

  const signOut = useCallback(async (): Promise<AuthServiceResult> => {
    isManualSignOutRef.current = true;
    const result = await signOutUser();
    if (!result.ok) {
      isManualSignOutRef.current = false;
      return result;
    }
    pendingRecoveryRef.current = false;
    pendingRecoveryUserIdRef.current = null;
    await clearPendingPasswordRecovery();
    setAuthLinkError(null);
    setPasswordRecoveryState('idle');
    return result;
  }, []);

  const hasRecoverySession = Boolean(
    session?.user && status === 'password_recovery' && !authLinkError
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session: status === 'authenticated' ? session : null,
      user: authenticatedUser,
      profile: status === 'authenticated' ? profile : null,
      isPasswordRecovery,
      passwordRecoveryState,
      hasRecoverySession,
      sessionExpiredNotice,
      authLinkError,
      cancelPasswordRecovery,
      completePasswordRecovery,
      clearSessionExpiredNotice,
      clearAuthLinkError,
      refreshProfile,
      handleAuthUrl,
      signOut,
    }),
    [
      status,
      session,
      authenticatedUser,
      profile,
      isPasswordRecovery,
      passwordRecoveryState,
      hasRecoverySession,
      sessionExpiredNotice,
      authLinkError,
      cancelPasswordRecovery,
      completePasswordRecovery,
      clearSessionExpiredNotice,
      clearAuthLinkError,
      refreshProfile,
      handleAuthUrl,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
