import * as ed from '@noble/ed25519';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { supabase } from '@/services/supabase';
import { isValidUuid } from '@/utils';

const STORAGE_KEY_INSTALLATION_ID = 'bidal_push_installation_id_v1';
const STORAGE_KEY_PRIVATE_KEY_HEX = 'bidal_push_installation_sk_v1';

const HEX_64_REGEX = /^[0-9a-f]{64}$/i;

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let sha512Wired = false;
let registeredInstallationIdCache: string | null = null;

function ensureSha512Configured(): void {
  if (sha512Wired) return;
  ed.hashes.sha512Async = async (
    message: Uint8Array
  ): Promise<Uint8Array<ArrayBuffer>> => {
    const copy = new Uint8Array(message.byteLength);
    copy.set(message);
    const digestBuffer = await Crypto.digest(
      Crypto.CryptoDigestAlgorithm.SHA512,
      copy
    );
    return new Uint8Array(digestBuffer);
  };
  sha512Wired = true;
}

export interface LocalInstallationIdentity {
  installationId: string;
  publicKeyHex: string;
}

/**
 * Loads or creates the device-local installation UUID and Ed25519 keypair.
 * Private key is encrypted at rest via Android Keystore / iOS Keychain
 * (WHEN_UNLOCKED_THIS_DEVICE_ONLY) and used in-memory only for PoP signing.
 */
async function getOrCreateLocalInstallation(): Promise<{
  installationId: string;
  secretKeyHex: string;
  publicKeyHex: string;
}> {
  ensureSha512Configured();

  const [existingId, existingSkHex] = await Promise.all([
    SecureStore.getItemAsync(STORAGE_KEY_INSTALLATION_ID, SECURE_STORE_OPTIONS),
    SecureStore.getItemAsync(STORAGE_KEY_PRIVATE_KEY_HEX, SECURE_STORE_OPTIONS),
  ]);

  if (
    existingId &&
    isValidUuid(existingId) &&
    existingSkHex &&
    HEX_64_REGEX.test(existingSkHex)
  ) {
    const skBytes = ed.etc.hexToBytes(existingSkHex);
    try {
      const pkBytes = await ed.getPublicKeyAsync(skBytes);
      return {
        installationId: existingId,
        secretKeyHex: existingSkHex.toLowerCase(),
        publicKeyHex: ed.etc.bytesToHex(pkBytes).toLowerCase(),
      };
    } finally {
      skBytes.fill(0);
    }
  }

  const installationId = Crypto.randomUUID();
  const skBytes = await Crypto.getRandomBytesAsync(32);
  try {
    const secretKeyHex = ed.etc.bytesToHex(skBytes).toLowerCase();
    const pkBytes = await ed.getPublicKeyAsync(skBytes);
    const publicKeyHex = ed.etc.bytesToHex(pkBytes).toLowerCase();

    await Promise.all([
      SecureStore.setItemAsync(
        STORAGE_KEY_INSTALLATION_ID,
        installationId,
        SECURE_STORE_OPTIONS
      ),
      SecureStore.setItemAsync(
        STORAGE_KEY_PRIVATE_KEY_HEX,
        secretKeyHex,
        SECURE_STORE_OPTIONS
      ),
    ]);

    return { installationId, secretKeyHex, publicKeyHex };
  } finally {
    skBytes.fill(0);
  }
}

/**
 * Ensures this physical app installation's Ed25519 public key is registered
 * on the backend via `verify-installation-push-registration`.
 */
export async function ensureDeviceInstallationRegistered(): Promise<LocalInstallationIdentity | null> {
  if (Platform.OS === 'web') return null;

  const { installationId, publicKeyHex } = await getOrCreateLocalInstallation();

  if (registeredInstallationIdCache === installationId) {
    return { installationId, publicKeyHex };
  }

  const { data, error } = await supabase.functions.invoke(
    'verify-installation-push-registration',
    {
      body: {
        action: 'register_installation',
        installationId,
        publicKeyHex,
      },
    }
  );

  if (error || !data || (data as { ok?: boolean }).ok !== true) {
    return null;
  }

  registeredInstallationIdCache = installationId;
  return { installationId, publicKeyHex };
}

/**
 * Signs the canonical Phase 2.4 Proof-of-Possession challenge string using
 * the installation's Ed25519 private key stored in SecureStore.
 */
export async function signPushOwnershipChallenge(params: {
  challengeId: string;
  userId: string;
  installationId: string;
  expoPushToken: string;
  nonce: string;
}): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  ensureSha512Configured();

  const existingSkHex = await SecureStore.getItemAsync(
    STORAGE_KEY_PRIVATE_KEY_HEX,
    SECURE_STORE_OPTIONS
  );
  if (!existingSkHex || !HEX_64_REGEX.test(existingSkHex)) {
    return null;
  }

  const canonical = `bidal:push-pop:v1:${params.challengeId}:${params.userId}:${params.installationId}:${params.expoPushToken}:${params.nonce}`;
  const msgBytes = new TextEncoder().encode(canonical);
  const skBytes = ed.etc.hexToBytes(existingSkHex);

  try {
    const signature = await ed.signAsync(msgBytes, skBytes);
    return ed.etc.bytesToHex(signature).toLowerCase();
  } finally {
    skBytes.fill(0);
  }
}
