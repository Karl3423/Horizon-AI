import { describe, expect, it } from 'vitest';
import { decodeText, encodeText } from '../data/encode-utils.js';

describe('encodeText / decodeText', () => {
  it('round-trips base64', () => {
    const enc = encodeText('Hello, Wörld!', 'base64');
    expect(enc).toBe(Buffer.from('Hello, Wörld!', 'utf8').toString('base64'));
    expect(decodeText(enc, 'base64')).toBe('Hello, Wörld!');
  });

  it('round-trips base64url without padding chars', () => {
    const enc = encodeText('subject?value=1&x=2', 'base64url');
    expect(enc).not.toContain('+');
    expect(enc).not.toContain('/');
    expect(decodeText(enc, 'base64url')).toBe('subject?value=1&x=2');
  });

  it('round-trips hex', () => {
    expect(encodeText('AB', 'hex')).toBe('4142');
    expect(decodeText('4142', 'hex')).toBe('AB');
  });

  it('round-trips url encoding', () => {
    expect(encodeText('a b&c', 'url')).toBe('a%20b%26c');
    expect(decodeText('a%20b%26c', 'url')).toBe('a b&c');
  });

  it('rejects malformed hex', () => {
    expect(() => decodeText('xyz', 'hex')).toThrow(/Invalid hex/);
    expect(() => decodeText('abc', 'hex')).toThrow(/Invalid hex/);
  });
});
