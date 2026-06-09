import { defineTool } from '@horizon/tool-framework';
import { assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  url: z.string().url(),
  selector: z.string().optional(),
  maxBytes: z.number().int().positive().max(5_000_000).default(2_000_000),
});

const MAX_REDIRECTS = 5;

/** Fetch following redirects manually, re-validating every hop against the egress guard. */
async function guardedScrapeFetch(rawUrl: string): Promise<{ res: Response; finalUrl: string }> {
  let current = rawUrl;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const validated = assertEgressAllowed(current);
    const res = await fetch(validated, {
      headers: { 'User-Agent': 'HorizonAI/0.1 (+https://horizon.ai/bot)' },
      redirect: 'manual',
    });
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

const Output = z.object({
  url: z.string(),
  status: z.number(),
  contentType: z.string(),
  textContent: z.string(),
});

/**
 * Lightweight HTTP scraper using fetch + a tiny HTML-to-text reducer.
 * Use the `internet.browser` tool when JavaScript rendering is required.
 */
export const WebScraperTool = defineTool({
  id: 'internet.scrape',
  name: 'Web Scraper',
  description: 'Fetches a URL and returns extracted text (no JavaScript rendering).',
  category: 'internet',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['network.egress'],
  async execute(_ctx, input) {
    const { res } = await guardedScrapeFetch(input.url);
    const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
    const reader = res.body?.getReader();
    if (!reader) {
      return { url: input.url, status: res.status, contentType, textContent: '' };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < input.maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
      }
    }
    await reader.cancel().catch(() => {});
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    let text: string;
    if (contentType.includes('html')) {
      text = htmlToText(buf.toString('utf8'));
    } else if (contentType.includes('json')) {
      text = buf.toString('utf8');
    } else if (contentType.startsWith('text/')) {
      text = buf.toString('utf8');
    } else {
      text = `[binary content (${buf.length} bytes)]`;
    }
    return { url: input.url, status: res.status, contentType, textContent: text };
  },
});

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
