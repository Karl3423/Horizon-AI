import { defineTool } from '@horizon/tool-framework';
import { assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';
import { parseFeed } from './feed-utils.js';

const Input = z
  .object({
    url: z.string().url(),
    maxItems: z.number().int().positive().max(500).default(50),
    timeoutMs: z.number().int().positive().max(60_000).default(15_000),
  })
  .strict();

const Output = z
  .object({
    feedTitle: z.string().nullable(),
    items: z.array(
      z.object({
        title: z.string(),
        link: z.string(),
        published: z.string().optional(),
        summary: z.string().optional(),
      }),
    ),
  })
  .strict();

export const RssReaderTool = defineTool({
  id: 'internet.rss',
  name: 'RSS / Atom Reader',
  description:
    'Fetches and parses an RSS or Atom feed, returning the feed title and a list of items (title, link, published date, summary). The feed URL passes through the SSRF/egress guard.',
  category: 'internet',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['network.egress'],
  async execute(_ctx, input) {
    const url = assertEgressAllowed(input.url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'HorizonAI/0.1 (+https://horizon.ai/bot)',
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
        },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Feed fetch failed: ${res.status}`);
      const xml = await res.text();
      const parsed = parseFeed(xml, input.maxItems);
      return { feedTitle: parsed.title ?? null, items: parsed.items };
    } finally {
      clearTimeout(timer);
    }
  },
});
