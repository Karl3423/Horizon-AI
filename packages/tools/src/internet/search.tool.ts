import { defineTool } from '@horizon/tool-framework';
import { guardedFetch } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  query: z.string().min(1).max(500),
  provider: z.enum(['tavily', 'serper', 'auto']).default('auto'),
  maxResults: z.number().int().positive().max(20).default(8),
});

const Output = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.string().url(),
      snippet: z.string().optional(),
      score: z.number().optional(),
    }),
  ),
  provider: z.string(),
});

interface SearchProviderConfig {
  readonly tavilyApiKey?: string;
  readonly serperApiKey?: string;
}

export function makeSearchTool(cfg: SearchProviderConfig) {
  return defineTool({
    id: 'internet.search',
    name: 'Web Search',
    description: 'Searches the public web (Tavily or Serper).',
    category: 'internet',
    inputSchema: Input,
    outputSchema: Output,
    permissions: ['network.egress'],
    async execute(_ctx, input) {
      const choice =
        input.provider === 'auto'
          ? cfg.tavilyApiKey
            ? 'tavily'
            : cfg.serperApiKey
              ? 'serper'
              : null
          : input.provider;
      if (!choice) throw new Error('No search provider configured');
      if (choice === 'tavily')
        return await tavilySearch(cfg.tavilyApiKey!, input.query, input.maxResults);
      return await serperSearch(cfg.serperApiKey!, input.query, input.maxResults);
    },
  });
}

async function tavilySearch(apiKey: string, query: string, max: number) {
  const res = await guardedFetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey, query, max_results: max, search_depth: 'basic' }),
  });
  if (!res.ok) throw new Error(`Tavily error: ${res.status}`);
  const json = (await res.json()) as {
    results?: Array<{ title: string; url: string; content?: string; score?: number }>;
  };
  return {
    provider: 'tavily',
    results: (json.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      ...(r.content && { snippet: r.content }),
      ...(r.score !== undefined && { score: r.score }),
    })),
  };
}

async function serperSearch(apiKey: string, query: string, max: number) {
  const res = await guardedFetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: query, num: max }),
  });
  if (!res.ok) throw new Error(`Serper error: ${res.status}`);
  const json = (await res.json()) as {
    organic?: Array<{ title: string; link: string; snippet?: string }>;
  };
  return {
    provider: 'serper',
    results: (json.organic ?? []).map((r) => ({
      title: r.title,
      url: r.link,
      ...(r.snippet && { snippet: r.snippet }),
    })),
  };
}
