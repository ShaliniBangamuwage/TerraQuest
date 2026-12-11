import { ServiceUnavailableException } from '@nestjs/common';
import {
  decryptGoogleSecret,
  encryptGoogleSecret,
  validateGoogleRedirectUri,
} from './google-oauth.security';

const key = 'a'.repeat(64);

describe('Google OAuth secret and redirect security', () => {
  it('encrypts credentials with authenticated encryption and rejects tampering or the wrong key', () => {
    const encrypted = encryptGoogleSecret('refresh-token-value', key);
    expect(encrypted).not.toContain('refresh-token-value');
    expect(decryptGoogleSecret(encrypted, key)).toBe('refresh-token-value');
    expect(() => decryptGoogleSecret(encrypted, 'b'.repeat(64))).toThrow(ServiceUnavailableException);
    const [iv, tag, ciphertext] = encrypted.split('.');
    const alteredTag = `${tag[0] === 'A' ? 'B' : 'A'}${tag.slice(1)}`;
    const altered = `${iv}.${alteredTag}.${ciphertext}`;
    expect(() => decryptGoogleSecret(altered, key)).toThrow(ServiceUnavailableException);
  });

  it('fails closed without a valid 32-byte encryption key', () => {
    expect(() => encryptGoogleSecret('secret')).toThrow(ServiceUnavailableException);
    expect(() => encryptGoogleSecret('secret', 'not-a-key')).toThrow(ServiceUnavailableException);
  });

  it('accepts only the fixed callback endpoint over HTTPS or local development HTTP', () => {
    const valid = 'https://api.example.test/api/google/oauth/callback';
    expect(validateGoogleRedirectUri(valid)).toBe(valid);
    expect(validateGoogleRedirectUri('http://localhost:3000/api/google/oauth/callback'))
      .toBe('http://localhost:3000/api/google/oauth/callback');
    for (const invalid of [
      'https://api.example.test/api/google/oauth/callback/other',
      'https://api.example.test/api/google/oauth/callback?next=https://attacker.test',
      'https://api.example.test/api/google/oauth/callback#fragment',
      'http://api.example.test/api/google/oauth/callback',
    ]) {
      expect(() => validateGoogleRedirectUri(invalid)).toThrow(ServiceUnavailableException);
    }
  });
});
