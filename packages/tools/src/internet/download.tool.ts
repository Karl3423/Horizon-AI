import { createHash } from 'node:crypto';
import { defineTool } from '@horizon/tool-framework';
import {
  type EgressGuardOptions,
  assertEgressAllowed,
  assertSafeRelPath,
} from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    url: z.string().url(),
    outputPath: z.string().min(1).max(512),
    maxBytes: z.number().int().positive().max(500_000_000).default(50_000_000),
    timeoutMs: z.number().int().positive().max(120_000).default(30_000),
    allowlist: z.array(z.string()).max(50).optional(),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    mime: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    sha256: z.string(),
    truncated: z.boolean(),
  })
  .strict();

const MAX_REDIRECTS = 5;

/** Follow redirects manually, re-validating every hop against the egress guard. */
async function guardedRequest(
  url: string,
  guard: EgressGuardOptions,
  signal: AbortSignal,
): Promise<{ res: Response; finalUrl: string }> {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const validated = assertEgressAllowed(current, guard);
    const res = await fetch(validated, { redirect: 'manual', signal });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { res, finalUrl: current };
      current = new URL(loc, validated).toString();
      continue;
    }
    return { res, finalUrl: current };
  }
  throw new Error('Too many redirects');
}

export const InternetDownloadTool = defineTool({
  id: 'internet.download',
  name: 'Download File',
  description:
    'Securely downloads a URL into the workspace. Every hop (including redirects) is validated by an SSRF/egress guard that blocks loopback and private networks; use `allowlist` to permit specific internal hosts. The response is streamed with a hard `maxBytes` cap and the result is hashed. Returns the saved path, detected MIME type, byte size and sha256.',
  category: 'internet',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['network.egress', 'fs.write'],
  async execute(ctx, input) {
    const outRel = assertSafeRelPath(input.outputPath);
    const guard: EgressGuardOptions = input.allowlist ? { allowlist: input.allowlist } : {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const { res } = await guardedRequest(input.url, guard, controller.signal);
      if (!res.ok) throw new Error(`Download failed with HTTP ${res.status}`);
      const mime = (res.headers.get('content-type') ?? 'application/octet-stream')
        .split(';')[0]
        ?.trim();

      const hash = createHash('sha256');
      const chunks: Buffer[] = [];
      let total = 0;
      let truncated = false;
      const reader = res.body?.getReader();
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          let buf = Buffer.from(value);
          if (total + buf.length > input.maxBytes) {
            buf = buf.subarray(0, input.maxBytes - total);
            truncated = true;
          }
          chunks.push(buf);
          hash.update(buf);
          total += buf.length;
          if (truncated) break;
        }
        await reader.cancel().catch(() => {});
      }

      const body = Buffer.concat(chunks);
      await ctx.workspace.writeFile(outRel, body);
      return {
        outputPath: outRel,
        mime: mime || 'application/octet-stream',
        sizeBytes: body.byteLength,
        sha256: hash.digest('hex'),
        truncated,
      };
    } finally {
      clearTimeout(timer);
    }
  },
});
