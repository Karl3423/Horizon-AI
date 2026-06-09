import { defineTool } from '@horizon/tool-framework';
import { type EgressGuardOptions, assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    url: z.string().url(),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']).default('GET'),
    headers: z.record(z.string(), z.string()).default({}),
    body: z.string().max(5_000_000).optional(),
    maxBytes: z.number().int().positive().max(20_000_000).default(2_000_000),
    timeoutMs: z.number().int().positive().max(60_000).default(15_000),
    allowlist: z.array(z.string()).max(50).optional(),
  })
  .strict();

const Output = z
  .object({
    status: z.number().int(),
    ok: z.boolean(),
    finalUrl: z.string(),
    contentType: z.string(),
    headers: z.record(z.string(), z.string()),
    body: z.string(),
    truncated: z.boolean(),
  })
  .strict();

const MAX_REDIRECTS = 5;

/** Follow redirects manually, re-validating each hop against the egress guard. */
async function guardedRequest(
  url: string,
  init: RequestInit,
  guard: EgressGuardOptions,
  signal: AbortSignal,
): Promise<{ res: Response; finalUrl: string }> {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const validated = assertEgressAllowed(current, guard);
    const res = await fetch(validated, { ...init, redirect: 'manual', signal });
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

export const HttpRequestTool = defineTool({
  id: 'internet.http_request',
  name: 'HTTP Request',
  description:
    'Makes an HTTP request (GET/POST/PUT/PATCH/DELETE/HEAD) with optional headers and body, returning status and (text) response body. All targets — including redirect hops — pass through an SSRF/egress guard that blocks loopback and private networks. Use `allowlist` to permit specific internal hosts.',
  category: 'internet',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['network.egress'],
  async execute(_ctx, input) {
    const guard: EgressGuardOptions = input.allowlist ? { allowlist: input.allowlist } : {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const init: RequestInit = {
        method: input.method,
        headers: input.headers,
        ...(input.body !== undefined && input.method !== 'GET' && input.method !== 'HEAD'
          ? { body: input.body }
          : {}),
      };
      const { res, finalUrl } = await guardedRequest(input.url, init, guard, controller.signal);

      const headers: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        headers[k] = v;
      });
      const contentType = res.headers.get('content-type') ?? 'application/octet-stream';

      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      let truncated = false;
      if (reader) {
        while (total < input.maxBytes) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            total += value.length;
          }
        }
        if (total >= input.maxBytes) truncated = true;
        await reader.cancel().catch(() => {});
      }
      const body = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
      return {
        status: res.status,
        ok: res.ok,
        finalUrl,
        contentType,
        headers,
        body,
        truncated,
      };
    } finally {
      clearTimeout(timer);
    }
  },
});
