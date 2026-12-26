type DiagnosticValue = string | number | boolean | null | undefined;

const SENSITIVE_KEY_PATTERN =
  /token|secret|password|authorization|cookie|code_verifier|^code$|token_hash|email/i;

function sanitizePayload(
  payload?: Record<string, DiagnosticValue>
): Record<string, DiagnosticValue> | undefined {
  if (!payload) return undefined;
  const clean: Record<string, DiagnosticValue> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

/**
 * Strips query string and hash fragment from a URI before logging so
 * authorization codes, access tokens, and refresh tokens can never appear in logs.
 */
export function sanitizeUriForLogs(uri: string | null | undefined): string {
  if (!uri) return '(empty)';
  const hashIdx = uri.indexOf('#');
  const beforeHash = hashIdx >= 0 ? uri.slice(0, hashIdx) : uri;
  const queryIdx = beforeHash.indexOf('?');
  return queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
}

export function logAuthDiagnostic(
  stage: string,
  payload?: Record<string, DiagnosticValue>
): void {
  if (typeof __DEV__ === 'undefined' || !__DEV__) {
    return;
  }

  const sanitized = sanitizePayload(payload);
  if (sanitized && Object.keys(sanitized).length > 0) {
    console.info(`[BIDAL Auth] ${stage}`, sanitized);
  } else {
    console.info(`[BIDAL Auth] ${stage}`);
  }
}
