import type { UserId } from '@horizon/shared-utils';
import type { ContextItem, ContextQuery, HorizonContextProvider } from './provider.js';

interface CachedEntry {
  readonly key: string;
  readonly items: ContextItem[];
  readonly cachedAt: number;
}

/**
 * Aggregates ContextProviders and fans out queries with bounded
 * concurrency. Results are merged + sorted and TTL-cached per
 * (user, query, provider) tuple.
 */
export class HorizonContextRegistry {
  private readonly providers = new Map<string, HorizonContextProvider>();
  private readonly cache = new Map<string, CachedEntry>();

  constructor(
    private readonly opts: {
      readonly ttlMs?: number;
      readonly maxConcurrency?: number;
      readonly perProviderTimeoutMs?: number;
    } = {},
  ) {}

  register(provider: HorizonContextProvider): void {
    this.providers.set(provider.id, provider);
  }

  unregister(id: string): void {
    this.providers.delete(id);
  }

  list(): HorizonContextProvider[] {
    return Array.from(this.providers.values());
  }

  async query(
    q: ContextQuery,
    opts: { providers?: readonly string[] } = {},
  ): Promise<ContextItem[]> {
    const selected = opts.providers
      ? (opts.providers
          .map((id) => this.providers.get(id))
          .filter(Boolean) as HorizonContextProvider[])
      : Array.from(this.providers.values());

    const ttl = this.opts.ttlMs ?? 30_000;
    const timeout = this.opts.perProviderTimeoutMs ?? 5_000;
    const concurrency = this.opts.maxConcurrency ?? 4;

    const results: ContextItem[] = [];
    let i = 0;
    const runOne = async (): Promise<void> => {
      while (i < selected.length) {
        const provider = selected[i++];
        if (!provider) continue;
        const key = cacheKey(provider.id, q.userId, q.query);
        const cached = this.cache.get(key);
        if (cached && Date.now() - cached.cachedAt < ttl) {
          results.push(...cached.items);
          continue;
        }
        try {
          const items = await Promise.race([
            provider.fetch(q),
            new Promise<ContextItem[]>((_, reject) =>
              setTimeout(() => reject(new Error('provider timeout')), timeout),
            ),
          ]);
          this.cache.set(key, { key, items, cachedAt: Date.now() });
          results.push(...items);
        } catch {
          /* swallow provider errors so one app cannot break context fetching */
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, selected.length) }, runOne));

    return results.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, q.limit ?? 25);
  }

  invalidate(userId?: UserId): void {
    if (!userId) {
      this.cache.clear();
      return;
    }
    for (const key of this.cache.keys()) {
      if (key.includes(`|${userId}|`)) this.cache.delete(key);
    }
  }
}

function cacheKey(providerId: string, userId: string, query: string): string {
  return `${providerId}|${userId}|${query}`;
}
