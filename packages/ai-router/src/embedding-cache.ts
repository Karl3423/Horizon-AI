import { LruTtlCache, stableHash } from './cache-util.js';
import type { RoutingPolicy } from './router.js';
import type { EmbeddingRequest } from './types.js';

/**
 * Opt-in cache for {@link AIRouter.embed}. Embeddings are deterministic for a
 * given (policy, model, input) tuple, so a hit always avoids a provider call.
 * Implementations may be sync or async; the router always awaits the result.
 */
export interface EmbeddingCache {
  get(key: string): number[][] | undefined | Promise<number[][] | undefined>;
  set(key: string, vectors: readonly (readonly number[])[]): void | Promise<void>;
}

/** Stable cache key for an embedding call: policy, model, dimensions, inputs. */
export function embeddingCacheKey(policy: RoutingPolicy, req: EmbeddingRequest): string {
  return stableHash({
    v: 1,
    policy,
    model: req.model ?? null,
    dimensions: req.dimensions ?? null,
    input: req.input,
  });
}

/** Default in-memory LRU + TTL {@link EmbeddingCache}. */
export class InMemoryEmbeddingCache implements EmbeddingCache {
  private readonly lru: LruTtlCache<number[][]>;

  constructor(opts: { readonly maxEntries?: number; readonly ttlMs?: number } = {}) {
    this.lru = new LruTtlCache<number[][]>(opts);
  }

  get size(): number {
    return this.lru.size;
  }

  get(key: string): number[][] | undefined {
    return this.lru.get(key);
  }

  set(key: string, vectors: readonly (readonly number[])[]): void {
    this.lru.set(
      key,
      vectors.map((v) => [...v]),
    );
  }

  clear(): void {
    this.lru.clear();
  }
}
