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
  signOutUser,
} from '../services/authService';
import type {
  AuthCallbackResult,
  AuthContextValue,
  AuthServiceResult,
  AuthStatus,
  UserProfile,
} from '../types';
import { parseAuthCallbackUrl } from '../utils/deepLink';
import { logAuthDiagnostic } from '../utils/diagnostics';

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: React.ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);
  const [authLinkError, setAuthLinkError] = useState<string | null>(null);

  const isManualSignOutRef = useRef(false);
  const hadActiveSessionRef = useRef(false);
  const initializedRef = useRef(false);
  const inFlightProfileUserIdRef = useRef<string | null>(null);
  const autoRefreshRunningRef = useRef(false);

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

      // Deduplication is centrally enforced inside processAuthCallbackUrl()
      const result = await processAuthCallbackUrl(url);
      if (!result.ok) {
        setAuthLinkError(
          result.errorMessage ?? 'الرابط غير صالح أو منتهي الصلاحية.'
        );
        if (parsed.isRecoveryPath) {
          setIsPasswordRecovery(true);
        }
        return result;
      }

      if (result.kind === 'recovery') {
        setIsPasswordRecovery(true);
      }

      return result;
    },
    []
  );

  // 1. Single coordinated session bootstrap + deadlock-free onAuthStateChange listener
  // IMPORTANT: Never call Supabase network methods synchronously inside onAuthStateChange.
  useEffect(() => {
    let isMounted = true;

    const { data: authSubscription } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (!isMounted) return;

        logAuthDiagnostic('auth.state_change', {
          event,
          hasSession: Boolean(nextSession?.user),
        });

        if (event === 'INITIAL_SESSION') {
          initializedRef.current = true;
          if (nextSession?.user) {
            hadActiveSessionRef.current = true;
            setSession(nextSession);
            setStatus('authenticated');
          } else {
            setSession(null);
            setProfile(null);
            setStatus('unauthenticated');
          }
          return;
        }

        if (event === 'PASSWORD_RECOVERY') {
          if (nextSession?.user) {
            hadActiveSessionRef.current = true;
            setSession(nextSession);
            setStatus('authenticated');
          }
          setIsPasswordRecovery(true);
          return;
        }

        if (event === 'SIGNED_OUT') {
          const expiredUnexpectedly =
            hadActiveSessionRef.current && !isManualSignOutRef.current;
          hadActiveSessionRef.current = false;
          isManualSignOutRef.current = false;

          setSession(null);
          setProfile(null);
          setIsPasswordRecovery(false);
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
          if (nextSession?.user) {
            hadActiveSessionRef.current = true;
            setSession(nextSession);
            setStatus('authenticated');
            setSessionExpiredNotice(false);
          }
        }
      }
    );

    // Fallback bootstrap in case INITIAL_SESSION fails or stored token is corrupted
    const verifyInitialSession = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!isMounted) return;

        if (error) {
          await supabase.auth.signOut().catch(() => undefined);
          initializedRef.current = true;
          setSession(null);
          setProfile(null);
          setStatus('unauthenticated');
          setSessionExpiredNotice(true);
          return;
        }

        if (!initializedRef.current) {
          initializedRef.current = true;
          if (data.session?.user) {
            hadActiveSessionRef.current = true;
            setSession(data.session);
            setStatus('authenticated');
          } else {
            setSession(null);
            setProfile(null);
            setStatus('unauthenticated');
          }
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

  // 2. Idempotent profile synchronization OUTSIDE onAuthStateChange (prevents lock deadlocks)
  const authenticatedUser = session?.user ?? null;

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

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
    setAuthLinkError(null);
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
    setIsPasswordRecovery(false);
    setAuthLinkError(null);
    const result = await signOutUser();
    if (!result.ok) {
      isManualSignOutRef.current = false;
    }
    return result;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: authenticatedUser,
      profile,
      isPasswordRecovery,
      sessionExpiredNotice,
      authLinkError,
      clearPasswordRecovery,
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
      sessionExpiredNotice,
      authLinkError,
      clearPasswordRecovery,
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
