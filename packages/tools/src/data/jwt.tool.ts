import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { decodeJwt, describeClaims, verifyJwt } from './jwt-utils.js';

const Input = z
  .object({
    token: z.string().min(1).max(100_000),
    /** Optional HMAC secret to verify an HS256/384/512 signature. */
    secret: z.string().max(4096).optional(),
  })
  .strict();

const Output = z
  .object({
    header: z.record(z.string(), z.unknown()),
    payload: z.record(z.string(), z.unknown()),
    signature: z.string(),
    algorithm: z.string(),
    verification: z.enum(['valid', 'invalid', 'unsupported', 'skipped']),
    claims: z
      .object({
        expiresAt: z.string().nullable(),
        issuedAt: z.string().nullable(),
        notBefore: z.string().nullable(),
        expired: z.boolean().nullable(),
      })
      .strict(),
  })
  .strict();

export const DataJwtDecodeTool = defineTool({
  id: 'data.jwt_decode',
  name: 'Decode JWT',
  description:
    'Decodes a JSON Web Token into its header and payload claims (no verification needed to read it) and normalizes the exp/iat/nbf timestamps to ISO strings with an `expired` flag. If `secret` is provided, the HS256/384/512 signature is verified; asymmetric algorithms are reported as "unsupported". Use to inspect bearer tokens and auth payloads.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const decoded = decodeJwt(input.token);
    const algorithm =
      typeof decoded.header.alg === 'string' ? (decoded.header.alg as string) : 'none';
    const verification = input.secret ? verifyJwt(input.token, input.secret).status : 'skipped';
    return {
      header: decoded.header,
      payload: decoded.payload,
      signature: decoded.signature,
      algorithm,
      verification,
      claims: describeClaims(decoded.payload),
    };
  },
});
