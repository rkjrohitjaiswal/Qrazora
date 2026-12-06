import { randomBytes } from 'crypto';

// Unambiguous URL-safe alphanumeric alphabet (excludes 0, O, I, l for human readability)
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DEFAULT_LENGTH = 8;

/**
 * Generates a cryptographically random short code using Node's crypto.randomBytes
 * with rejection sampling to avoid modulo bias.
 */
export function generateShortCode(length: number = DEFAULT_LENGTH): string {
  if (length < 6 || length > 32) {
    throw new Error('Short code length must be between 6 and 32.');
  }

  const alphabetLen = ALPHABET.length; // 58
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen; // 232
  let result = '';

  while (result.length < length) {
    const bytes = randomBytes(length * 2);
    for (let i = 0; i < bytes.length && result.length < length; i++) {
      const byte = bytes[i];
      if (byte < maxValidByte) {
        result += ALPHABET[byte % alphabetLen];
      }
    }
  }

  return result;
}
