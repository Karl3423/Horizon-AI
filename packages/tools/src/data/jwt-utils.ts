/**
 * Pure JWT inspection helpers for `data.jwt_decode`. Decodes the header and
 * payload without verification, and optionally verifies an HS256/384/512
 * (HMAC-SHA) signature when a secret is supplied. Asymmetric algorithms
 * (RS/ES/PS) are reported as `unsupported` for verification rather than
 * silently passing. No external dependencies.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface DecodedJwt {
  readonly header: Record<string, unknown>;
  readonly payload: Record<string, unknown>;
  readonly signature: string;
}

export type VerifyResult =
  | { readonly status: 'valid' }
  | { readonly status: 'invalid' }
  | { readonly status: 'unsupported'; readonly algorithm: string }
  | { readonly status: 'skipped' };

const HMAC_ALGOS: Record<string, string> = {
  HS256: 'sha256',
  HS384: 'sha384',
  HS512: 'sha512',
};

function b64urlToJson(segment: string): Record<string, unknown> {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  const parsed = JSON.parse(json) as unknown;
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('JWT segment is not a JSON object');
  }
  return parsed as Record<string, unknown>;
}

export function decodeJwt(token: string): DecodedJwt {
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    throw new Error(
      'Invalid JWT: expected three dot-separated segments (header.payload.signature).',
    );
  }
  const [h, p, s] = parts as [string, string, string];
  return { header: b64urlToJson(h), payload: b64urlToJson(p), signature: s };
}

export function verifyJwt(token: string, secret: string): VerifyResult {
  const decoded = decodeJwt(token);
  const alg = typeof decoded.header.alg === 'string' ? (decoded.header.alg as string) : 'none';
  const hashAlgo = HMAC_ALGOS[alg];
  if (!hashAlgo) return { status: 'unsupported', algorithm: alg };

  const [h, p, providedSig] = token.trim().split('.') as [string, string, string];
  const expected = createHmac(hashAlgo, secret).update(`${h}.${p}`).digest('base64url');

  const a = Buffer.from(expected);
  const b = Buffer.from(providedSig);
  if (a.length !== b.length) return { status: 'invalid' };
  return timingSafeEqual(a, b) ? { status: 'valid' } : { status: 'invalid' };
}

/** Convert common numeric date claims (exp/iat/nbf) to ISO strings for readability. */
export function describeClaims(payload: Record<string, unknown>): {
  expiresAt: string | null;
  issuedAt: string | null;
  notBefore: string | null;
  expired: boolean | null;
} {
  const toIso = (v: unknown): string | null =>
    typeof v === 'number' && Number.isFinite(v) ? new Date(v * 1000).toISOString() : null;
  const exp = payload.exp;
  const expired = typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 < Date.now() : null;
  return {
    expiresAt: toIso(exp),
    issuedAt: toIso(payload.iat),
    notBefore: toIso(payload.nbf),
    expired,
  };
}
