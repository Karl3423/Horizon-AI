import { LruTtlCache, stableHash } from './cache-util.js';
import type { RoutingPolicy } from './router.js';
import type { CompletionChunk, CompletionRequest } from './types.js';

/**
 * Opt-in response cache for {@link AIRouter.complete}. A hit replays the
 * previously-collected chunk sequence verbatim instead of calling a provider.
 * Implementations may be sync or async; the router always awaits the result.
 */
export interface CompletionCache {
  get(key: string): CompletionChunk[] | undefined | Promise<CompletionChunk[] | undefined>;
  set(key: string, chunks: readonly CompletionChunk[]): void | Promise<void>;
}

/**
 * Build the stable cache key for a completion call. Includes everything that
 * can change the model's output: policy, messages, model, temperature,
 * maxTokens, jsonMode, tools (+ toolChoice and stopSequences for safety).
 * Excludes non-deterministic / transport fields like `signal`.
 */
export function completionCacheKey(policy: RoutingPolicy, req: CompletionRequest): string {
  return stableHash({
    v: 1,
    policy,
    messages: req.messages,
    model: req.model ?? null,
    temperature: req.temperature ?? null,
    maxTokens: req.maxTokens ?? null,
    jsonMode: req.jsonMode ?? false,
    tools: req.tools ?? null,
    toolChoice: req.toolChoice ?? null,
    stopSequences: req.stopSequences ?? null,
  });
}

/**
 * Default in-memory LRU + TTL {@link CompletionCache}. Suitable for a single
 * process; swap in a Redis-backed implementation of the interface for shared
 * caching across instances.
 */
export class InMemoryCompletionCache implements CompletionCache {
  private readonly lru: LruTtlCache<CompletionChunk[]>;

  constructor(opts: { readonly maxEntries?: number; readonly ttlMs?: number } = {}) {
    this.lru = new LruTtlCache<CompletionChunk[]>(opts);
  }

  get size(): number {
    return this.lru.size;
  }

  get(key: string): CompletionChunk[] | undefined {
    return this.lru.get(key);
  }

  set(key: string, chunks: readonly CompletionChunk[]): void {
    this.lru.set(key, [...chunks]);
  }

  clear(): void {
    this.lru.clear();
  }
}
