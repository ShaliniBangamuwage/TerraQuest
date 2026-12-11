import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';

const algorithm = 'aes-256-gcm';

function encryptionKey(secret?: string): Buffer {
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new ServiceUnavailableException(
      'Google account linking is unavailable until GOOGLE_TOKEN_ENCRYPTION_KEY is configured with 32 random bytes in hex.',
    );
  }
  return Buffer.from(secret, 'hex');
}

export function encryptGoogleSecret(plaintext: string, secret?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(algorithm, encryptionKey(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

export function decryptGoogleSecret(envelope: string, secret?: string): string {
  const [ivText, tagText, ciphertextText, extra] = envelope.split('.');
  if (!ivText || !tagText || !ciphertextText || extra !== undefined) {
    throw new ServiceUnavailableException('Stored Google credentials could not be decrypted.');
  }
  try {
    const decipher = createDecipheriv(algorithm, encryptionKey(secret), Buffer.from(ivText, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new ServiceUnavailableException('Stored Google credentials could not be decrypted.');
  }
}

export function hashOAuthState(state: string): string {
  return createHash('sha256').update(state, 'utf8').digest('hex');
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function validateGoogleRedirectUri(value?: string): string {
  if (!value) {
    throw new ServiceUnavailableException('GOOGLE_OAUTH_REDIRECT_URI must be configured for Google account linking.');
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ServiceUnavailableException('GOOGLE_OAUTH_REDIRECT_URI is invalid.');
  }
  const localHttp = parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]');
  if ((!localHttp && parsed.protocol !== 'https:') ||
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      parsed.pathname !== '/api/google/oauth/callback' ||
      parsed.pathname.includes('//') || parsed.toString() !== value) {
    throw new ServiceUnavailableException(
      'GOOGLE_OAUTH_REDIRECT_URI must be the exact HTTPS /api/google/oauth/callback URL (HTTP is allowed only on localhost).',
    );
  }
  return value;
}
