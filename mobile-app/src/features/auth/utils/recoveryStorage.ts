import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * Minimal non-sensitive marker persisted in the project's existing AsyncStorage
 * so a pending password recovery session survives app restarts and can NEVER be
 * mistakenly promoted to a normal authenticated session.
 *
 * Security: NEVER stores access tokens, refresh tokens, passwords, or emails.
 */
const PENDING_RECOVERY_STORAGE_KEY = 'bidal.auth.pending_password_recovery.v1';

export interface PendingRecoveryMarker {
  pending: true;
  userId: string | null;
  startedAt: number;
}

function canUseStorage(): boolean {
  if (Platform.OS === 'web' && typeof window === 'undefined') {
    return false;
  }
  return true;
}

export async function markPendingPasswordRecovery(
  userId: string | null = null
): Promise<void> {
  if (!canUseStorage()) return;
  const payload: PendingRecoveryMarker = {
    pending: true,
    userId,
    startedAt: Date.now(),
  };
  try {
    await AsyncStorage.setItem(
      PENDING_RECOVERY_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // Non-fatal: in-memory recovery lock still enforces navigation protection
  }
}

export async function readPendingPasswordRecovery(): Promise<PendingRecoveryMarker | null> {
  if (!canUseStorage()) return null;
  try {
    const raw = await AsyncStorage.getItem(PENDING_RECOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRecoveryMarker>;
    if (parsed && parsed.pending === true) {
      return {
        pending: true,
        userId: typeof parsed.userId === 'string' ? parsed.userId : null,
        startedAt:
          typeof parsed.startedAt === 'number' ? parsed.startedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearPendingPasswordRecovery(): Promise<void> {
  if (!canUseStorage()) return;
  try {
    await AsyncStorage.removeItem(PENDING_RECOVERY_STORAGE_KEY);
  } catch {
    // Best-effort cleanup
  }
}
