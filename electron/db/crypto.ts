import { safeStorage } from 'electron';

const PREFIX_SAFE = 'safe:';
const PREFIX_PLAIN = 'plain:';

export function encryptSecret(plainText: string | null | undefined): string | null {
  if (!plainText) return null;
  if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(plainText);
    return `${PREFIX_SAFE}${encrypted.toString('base64')}`;
  }
  // Fallback only if OS keyring/DPAPI is unavailable in headless/restricted environment
  return `${PREFIX_PLAIN}${Buffer.from(plainText, 'utf8').toString('base64')}`;
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (stored.startsWith(PREFIX_SAFE)) {
    if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
      throw new Error('Electron safeStorage unavailable to decrypt credential');
    }
    const buf = Buffer.from(stored.slice(PREFIX_SAFE.length), 'base64');
    return safeStorage.decryptString(buf);
  }
  if (stored.startsWith(PREFIX_PLAIN)) {
    return Buffer.from(stored.slice(PREFIX_PLAIN.length), 'base64').toString('utf8');
  }
  return stored;
}

export function maskSecret(hasSecret: boolean): string {
  return hasSecret ? '••••••••' : '';
}
