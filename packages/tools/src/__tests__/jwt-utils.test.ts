import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodeJwt, describeClaims, verifyJwt } from '../data/jwt-utils.js';

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function sign(header: object, payload: object, secret: string): string {
  const h = b64url(header);
  const p = b64url(payload);
  const sig = createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${sig}`;
}

const SECRET = 'top-secret';
const TOKEN = sign(
  { alg: 'HS256', typ: 'JWT' },
  { sub: 'abc', exp: 1700000000, iat: 1699996400 },
  SECRET,
);

describe('decodeJwt', () => {
  it('decodes header and payload', () => {
    const d = decodeJwt(TOKEN);
    expect(d.header).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(d.payload.sub).toBe('abc');
  });

  it('rejects tokens without three segments', () => {
    expect(() => decodeJwt('a.b')).toThrow(/three/);
  });
});

describe('verifyJwt', () => {
  it('returns valid for a correct secret', () => {
    expect(verifyJwt(TOKEN, SECRET)).toEqual({ status: 'valid' });
  });

  it('returns invalid for a wrong secret', () => {
    expect(verifyJwt(TOKEN, 'wrong')).toEqual({ status: 'invalid' });
  });

  it('reports unsupported asymmetric algorithms', () => {
    const rs = sign({ alg: 'RS256', typ: 'JWT' }, { sub: 'x' }, SECRET);
    expect(verifyJwt(rs, SECRET)).toEqual({ status: 'unsupported', algorithm: 'RS256' });
  });
});

describe('describeClaims', () => {
  it('normalizes numeric date claims and computes expiry', () => {
    const c = describeClaims({ exp: 1700000000, iat: 1699996400 });
    expect(c.expiresAt).toBe(new Date(1700000000 * 1000).toISOString());
    expect(c.issuedAt).toBe(new Date(1699996400 * 1000).toISOString());
    expect(c.expired).toBe(true);
  });
});
