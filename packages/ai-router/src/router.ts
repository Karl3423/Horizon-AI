import { CircuitBreaker, UpstreamError } from '@horizon/shared-utils';
import { type CompletionCache, completionCacheKey } from './completion-cache.js';
import { type EmbeddingCache, embeddingCacheKey } from './embedding-cache.js';
import type {
  ImageEditSpec,
  ImageGenResult,
  ImageGenSpec,
  OpenAIImagesProvider,
} from './providers/openai-images.provider.js';
import type {
  Capability,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelProvider,
} from './types.js';

export type RoutingPolicy =
  | 'reasoning'
  | 'coding'
  | 'summarization'
  | 'vision'
  | 'embedding'
  | 'cheap';

export interface RoutingTask {
  readonly policy: RoutingPolicy;
  readonly preferredProvider?: ModelProvider['id'];
  readonly localFirst?: boolean;
  readonly requireCapabilities?: readonly Capability[];
}

export interface AIRouterOptions {
  readonly localFirst?: boolean;
  readonly providers: readonly ModelProvider[];
  readonly chains?: Partial<Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>>>;
  /**
   * Optional image-generation provider. Currently only OpenAI's gpt-image-1
   * is supported in V1; the field is typed as a union so additional providers
   * can be added later without breaking callers.
   */
  readonly imagesProvider?: OpenAIImagesProvider;
  /**
   * Optional response cache for {@link AIRouter.complete}. When omitted, calls
   * behave exactly as before (no caching). When provided, deterministic-ish
   * calls (temperature undefined or 0) are served from cache on a hit and
   * stored on a miss. See {@link InMemoryCompletionCache}.
   */
  readonly cache?: CompletionCache;
  /**
   * Optional cache for {@link AIRouter.embed}. When omitted, embedding calls
   * behave exactly as before. See {@link InMemoryEmbeddingCache}.
   */
  readonly embeddingCache?: EmbeddingCache;
}

/** Per-call overrides for {@link AIRouter.complete}. All optional. */
export interface CompleteOptions {
  /**
   * Cache the call even when `temperature > 0`. Off by default so only
   * deterministic-ish calls are cached.
   */
  readonly allowCacheForNonZeroTemperature?: boolean;
  /** Skip the cache entirely for this call (no read, no write). */
  readonly bypassCache?: boolean;
}

const DEFAULT_CHAINS: Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>> = {
  reasoning: ['anthropic', 'openai', 'mistral', 'ollama'],
  coding: ['anthropic', 'openai', 'mistral', 'ollama'],
  summarization: ['mistral', 'openai', 'ollama', 'anthropic'],
  vision: ['openai', 'anthropic'],
  embedding: ['openai', 'mistral', 'ollama'],
  cheap: ['ollama', 'mistral', 'openai', 'anthropic'],
};

export class AIRouter {
  private readonly providers: Map<ModelProvider['id'], ModelProvider>;
  private readonly breakers: Map<ModelProvider['id'], CircuitBreaker>;
  private readonly chains: Partial<Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>>>;
  private readonly localFirst: boolean;
  private readonly imagesProvider: OpenAIImagesProvider | null;
  private readonly completionCache: CompletionCache | null;
  private readonly embeddingCache: EmbeddingCache | null;

  constructor(opts: AIRouterOptions) {
    this.providers = new Map(opts.providers.map((p) => [p.id, p]));
    this.breakers = new Map(opts.providers.map((p) => [p.id, new CircuitBreaker(5, 30_000)]));
    this.chains = opts.chains ?? DEFAULT_CHAINS;
    this.localFirst = opts.localFirst ?? false;
    this.imagesProvider = opts.imagesProvider ?? null;
    this.completionCache = opts.cache ?? null;
    this.embeddingCache = opts.embeddingCache ?? null;
  }

  get hasImageGeneration(): boolean {
    return this.imagesProvider?.isConfigured ?? false;
  }

  async generateImage(spec: ImageGenSpec): Promise<ImageGenResult> {
    if (!this.imagesProvider) {
      throw new UpstreamError(
        'ai-router',
        'No image-generation provider configured. Set OPENAI_API_KEY and pass OpenAIImagesProvider to AIRouter.',
      );
    }
    return this.imagesProvider.generate(spec);
  }

  async editImage(spec: ImageEditSpec): Promise<ImageGenResult> {
    if (!this.imagesProvider) {
      throw new UpstreamError(
        'ai-router',
        'No image-generation provider configured. Set OPENAI_API_KEY and pass OpenAIImagesProvider to AIRouter.',
      );
    }
    return this.imagesProvider.edit(spec);
  }

  resolve(task: RoutingTask): ModelProvider[] {
    let chain: ReadonlyArray<ModelProvider['id']> =
      this.chains[task.policy] ?? DEFAULT_CHAINS[task.policy];
    if (task.preferredProvider) {
      chain = [task.preferredProvider, ...chain.filter((id) => id !== task.preferredProvider)];
    }
    if (this.localFirst || task.localFirst) {
      chain = ['ollama', ...chain.filter((id) => id !== 'ollama')];
    }
    const resolved: ModelProvider[] = [];
    for (const id of chain) {
      const p = this.providers.get(id);
      if (!p || !p.isConfigured) continue;
      if (
        task.requireCapabilities &&
        !task.requireCapabilities.every((c) => p.capabilities.includes(c))
      )
        continue;
      const breaker = this.breakers.get(id);
      if (breaker && breaker.currentState === 'open') continue;
      resolved.push(p);
    }
    return resolved;
  }

  private isCompletionCacheable(req: CompletionRequest, options?: CompleteOptions): boolean {
    if (this.completionCache == null) return false;
    if (options?.bypassCache) return false;
    if (options?.allowCacheForNonZeroTemperature) return true;
    const t = req.temperature;
    return t === undefined || t <= 0;
  }

  async *complete(
    task: RoutingTask,
    req: CompletionRequest,
    options?: CompleteOptions,
  ): AsyncIterable<CompletionChunk> {
    const cacheable = this.isCompletionCacheable(req, options);
    const cacheKey = cacheable ? completionCacheKey(task.policy, req) : null;
    if (cacheKey && this.completionCache) {
      const hit = await this.completionCache.get(cacheKey);
      if (hit) {
        for (const chunk of hit) yield chunk;
        return;
      }
    }

    const candidates = this.resolve(task);
    if (candidates.length === 0) {
      throw new UpstreamError('ai-router', `No provider available for policy ${task.policy}`);
    }
    let lastError: unknown = null;
    for (const provider of candidates) {
      const breaker = this.breakers.get(provider.id);
      try {
        const stream = await (breaker
          ? breaker.exec(async () => provider.complete(req))
          : provider.complete(req));
        const collected: CompletionChunk[] | null = cacheKey ? [] : null;
        for await (const chunk of stream) {
          if (collected) collected.push(chunk);
          yield chunk;
        }
        if (cacheKey && collected && this.completionCache) {
          await this.completionCache.set(cacheKey, collected);
        }
        return;
      } catch (e) {
        lastError = e;
      }
    }
    throw new UpstreamError('ai-router', 'All providers failed', lastError);
  }

  async embed(task: RoutingTask, req: EmbeddingRequest): Promise<number[][]> {
    const cacheKey = this.embeddingCache ? embeddingCacheKey(task.policy, req) : null;
    if (cacheKey && this.embeddingCache) {
      const hit = await this.embeddingCache.get(cacheKey);
      if (hit) return hit;
    }

    const candidates = this.resolve(task).filter((p) => p.embed);
    if (candidates.length === 0) {
      throw new UpstreamError('ai-router', 'No embedding provider available');
    }
    let lastError: unknown = null;
    for (const p of candidates) {
      try {
        const result = await p.embed!(req);
        if (cacheKey && this.embeddingCache) {
          await this.embeddingCache.set(cacheKey, result);
        }
        return result;
      } catch (e) {
        lastError = e;
      }
    }
    throw new UpstreamError('ai-router', 'All embedding providers failed', lastError);
  }
}
