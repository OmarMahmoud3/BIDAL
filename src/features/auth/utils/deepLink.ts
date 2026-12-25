import * as AuthSession from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export type AuthRedirectPath = 'auth/callback' | 'auth/reset-password';

export interface AuthRuntimeInfo {
  executionEnvironment: string;
  isExpoGo: boolean;
  supportsCustomScheme: boolean;
  configuredScheme: string;
}

export interface ParsedAuthCallback {
  isAuthUrl: boolean;
  isRecoveryPath: boolean;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export function getAuthRuntimeInfo(): AuthRuntimeInfo {
  const execEnv =
    Constants.executionEnvironment ?? ExecutionEnvironment.Bare;
  const isExpoGo = execEnv === ExecutionEnvironment.StoreClient;
  const schemeRaw = Constants.expoConfig?.scheme;
  const configuredScheme = Array.isArray(schemeRaw)
    ? (schemeRaw[0] ?? 'bidal')
    : (schemeRaw ?? 'bidal');

  return {
    executionEnvironment: String(execEnv),
    isExpoGo,
    supportsCustomScheme: !isExpoGo,
    configuredScheme,
  };
}

/**
 * Generates an Expo-compatible redirect URI:
 * - In Development/Production Builds: bidal://auth/callback (or bidal://auth/reset-password)
 * - In Expo Go: exp://<host>:8081/--/auth/callback (note: Expo Go does NOT register bidal://)
 */
export function getAuthRedirectUri(
  path: AuthRedirectPath = 'auth/callback'
): string {
  return AuthSession.makeRedirectUri({
    scheme: 'bidal',
    path,
  });
}

function parseParamString(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw) return result;

  const trimmed = raw.startsWith('?') || raw.startsWith('#') ? raw.slice(1) : raw;
  if (!trimmed) return result;

  for (const pair of trimmed.split('&')) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    try {
      const key = decodeURIComponent(pair.slice(0, eqIndex).replace(/\+/g, ' '));
      const value = decodeURIComponent(
        pair.slice(eqIndex + 1).replace(/\+/g, ' ')
      );
      result[key] = value;
    } catch {
      // Ignore malformed percent-encoding without crashing
    }
  }
  return result;
}

/**
 * Safely parses an incoming auth deep link (query + hash fragment).
 * Never logs tokens, codes, or secrets.
 */
export function parseAuthCallbackUrl(url: string): ParsedAuthCallback {
  const empty: ParsedAuthCallback = {
    isAuthUrl: false,
    isRecoveryPath: false,
    code: null,
    tokenHash: null,
    type: null,
    accessToken: null,
    refreshToken: null,
    error: null,
    errorCode: null,
    errorDescription: null,
  };

  if (!url || typeof url !== 'string') {
    return empty;
  }

  const hashIndex = url.indexOf('#');
  const beforeHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hashPart = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';

  const queryIndex = beforeHash.indexOf('?');
  const pathPart = (
    queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash
  ).toLowerCase();
  const queryPart = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';

  const queryParams = parseParamString(queryPart);
  const hashParams = parseParamString(hashPart);

  const getParam = (key: string): string | null => {
    const val = queryParams[key] ?? hashParams[key] ?? null;
    return val && val.trim().length > 0 ? val.trim() : null;
  };

  const code = getParam('code');
  const tokenHash = getParam('token_hash');
  const type = getParam('type');
  const accessToken = getParam('access_token');
  const refreshToken = getParam('refresh_token');
  const error = getParam('error');
  const errorCode = getParam('error_code');
  const errorDescription = getParam('error_description');

  const isRecoveryPath =
    pathPart.includes('reset-password') || type === 'recovery';

  const isAuthPath =
    pathPart.includes('auth/callback') ||
    pathPart.includes('auth/reset-password') ||
    pathPart.includes('/reset-password');

  const hasAuthPayload = Boolean(
    code || tokenHash || accessToken || error || errorCode
  );

  return {
    isAuthUrl: isAuthPath || hasAuthPayload,
    isRecoveryPath,
    code,
    tokenHash,
    type,
    accessToken,
    refreshToken,
    error,
    errorCode,
    errorDescription,
  };
}
