import { defineTool } from '@horizon/tool-framework';
import { assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';
import { parseSitemap } from './feed-utils.js';

const Input = z
  .object({
    url: z.string().url(),
    maxUrls: z.number().int().positive().max(50_000).default(2000),
    timeoutMs: z.number().int().positive().max(60_000).default(15_000),
  })
  .strict();

const Output = z
  .object({
    urls: z.array(
      z.object({
        loc: z.string(),
        lastmod: z.string().optional(),
      }),
    ),
    childSitemaps: z.array(z.string()),
    isIndex: z.boolean(),
  })
  .strict();

export const SitemapExtractorTool = defineTool({
  id: 'internet.sitemap',
  name: 'Sitemap Extractor',
  description:
    'Fetches an XML sitemap (or sitemap index) and extracts the contained URLs (with lastmod) and any child sitemap references. The URL passes through the SSRF/egress guard.',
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
        headers: { 'User-Agent': 'HorizonAI/0.1 (+https://horizon.ai/bot)' },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Sitemap fetch failed: ${res.status}`);
      const xml = await res.text();
      const parsed = parseSitemap(xml, input.maxUrls);
      return {
        urls: parsed.urls,
        childSitemaps: parsed.sitemaps,
        isIndex: parsed.sitemaps.length > 0 && parsed.urls.length === 0,
      };
    } finally {
      clearTimeout(timer);
    }
  },
});
