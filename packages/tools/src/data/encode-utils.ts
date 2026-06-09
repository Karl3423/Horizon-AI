/**
 * Pure encode/decode helpers for `data.encode`. Supports base64, base64url,
 * hex, and URL-component encodings. UTF-8 is used as the plaintext charset.
 * No dependencies — fully unit-testable.
 */

export type TextEncoding = 'base64' | 'base64url' | 'hex' | 'url';

export function encodeText(input: string, encoding: TextEncoding): string {
  switch (encoding) {
    case 'base64':
      return Buffer.from(input, 'utf8').toString('base64');
    case 'base64url':
      return Buffer.from(input, 'utf8').toString('base64url');
    case 'hex':
      return Buffer.from(input, 'utf8').toString('hex');
    case 'url':
      return encodeURIComponent(input);
  }
}

export function decodeText(input: string, encoding: TextEncoding): string {
  switch (encoding) {
    case 'base64':
      return Buffer.from(input, 'base64').toString('utf8');
    case 'base64url':
      return Buffer.from(input, 'base64url').toString('utf8');
    case 'hex': {
      if (!/^[0-9a-fA-F]*$/.test(input) || input.length % 2 !== 0) {
        throw new Error('Invalid hex string: must contain an even number of hex digits.');
      }
      return Buffer.from(input, 'hex').toString('utf8');
    }
    case 'url':
      return decodeURIComponent(input);
  }
}
