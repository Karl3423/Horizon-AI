import { CircuitBreaker, UpstreamError } from '@horizon/shared-utils';
import type {
  Capability,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelProvider,
} from './types.js';
import type {
  ImageEditSpec,
  ImageGenSpec,
  ImageGenResult,
  OpenAIImagesProvider,
} from './providers/openai-images.provider.js';

export type RoutingPolicy = 'reasoning' | 'coding' | 'summarization' | 'vision' | 'embedding' | 'cheap';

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

  constructor(opts: AIRouterOptions) {
    this.providers = new Map(opts.providers.map((p) => [p.id, p]));
    this.breakers = new Map(opts.providers.map((p) => [p.id, new CircuitBreaker(5, 30_000)]));
    this.chains = opts.chains ?? DEFAULT_CHAINS;
    this.localFirst = opts.localFirst ?? false;
    this.imagesProvider = opts.imagesProvider ?? null;
  }

  get hasImageGeneration(): boolean {
    return this.imagesProvider != null && this.imagesProvider.isConfigured;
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
    let chain: ReadonlyArray<ModelProvider['id']> = this.chains[task.policy] ?? DEFAULT_CHAINS[task.policy];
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

  async *complete(task: RoutingTask, req: CompletionRequest): AsyncIterable<CompletionChunk> {
    const candidates = this.resolve(task);
    if (candidates.length === 0) {
      throw new UpstreamError('ai-router', 'No provider available for policy ' + task.policy);
    }
    let lastError: unknown = null;
    for (const provider of candidates) {
      const breaker = this.breakers.get(provider.id);
      try {
        const stream = await (breaker ? breaker.exec(async () => provider.complete(req)) : provider.complete(req));
        for await (const chunk of stream) yield chunk;
        return;
      } catch (e) {
        lastError = e;
      }
    }
    throw new UpstreamError('ai-router', 'All providers failed', lastError);
  }

  async embed(task: RoutingTask, req: EmbeddingRequest): Promise<number[][]> {
    const candidates = this.resolve(task).filter((p) => p.embed);
    if (candidates.length === 0) {
      throw new UpstreamError('ai-router', 'No embedding provider available');
    }
    let lastError: unknown = null;
    for (const p of candidates) {
      try {
        return await p.embed!(req);
      } catch (e) {
        lastError = e;
      }
    }
    throw new UpstreamError('ai-router', 'All embedding providers failed', lastError);
  }
}
