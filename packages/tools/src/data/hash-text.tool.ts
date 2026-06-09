import { createHash, createHmac } from 'node:crypto';
import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const ALGORITHMS = ['sha256', 'sha1', 'md5', 'sha512', 'sha384', 'sha224'] as const;

const Input = z
  .object({
    text: z.string().max(20_000_000),
    algorithms: z.array(z.enum(ALGORITHMS)).min(1).max(6).default(['sha256']),
    encoding: z.enum(['hex', 'base64', 'base64url']).default('hex'),
    /** When provided, an HMAC is computed with this secret key instead of a plain digest. */
    hmacKey: z.string().max(4096).optional(),
  })
  .strict();

const Output = z
  .object({
    mode: z.enum(['digest', 'hmac']),
    encoding: z.string(),
    hashes: z.record(z.string(), z.string()),
  })
  .strict();

export const DataHashTextTool = defineTool({
  id: 'data.hash_text',
  name: 'Hash Text',
  description:
    'Computes one or more cryptographic hashes (sha256/sha1/md5/sha512/sha384/sha224) of an in-memory string and returns them encoded as hex, base64, or base64url. Provide `hmacKey` to compute keyed HMAC digests instead of plain hashes. Use for fingerprinting strings, signing payloads, or comparing values.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const hashes: Record<string, string> = {};
    for (const algo of input.algorithms) {
      const h = input.hmacKey
        ? createHmac(algo, input.hmacKey).update(input.text, 'utf8')
        : createHash(algo).update(input.text, 'utf8');
      hashes[algo] = h.digest(input.encoding);
    }
    const mode: 'digest' | 'hmac' = input.hmacKey ? 'hmac' : 'digest';
    return {
      mode,
      encoding: input.encoding,
      hashes,
    };
  },
});
