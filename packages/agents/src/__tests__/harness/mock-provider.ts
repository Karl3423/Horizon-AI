import {
  AIRouter,
  type Capability,
  type CompletionChunk,
  type CompletionRequest,
  type EmbeddingRequest,
  type ModelInfo,
  type ModelProvider,
  type RoutingPolicy,
} from '@horizon/ai-router';

export type Responder = (req: CompletionRequest) => string;
export type Embedder = (req: EmbeddingRequest) => number[][];
export type FinishReason = 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'error';

export interface MockProviderOptions {
  /** Returns the assistant text for a completion request. Defaults to '{}'. */
  readonly responder?: Responder;
  readonly embedder?: Embedder;
  readonly capabilities?: readonly Capability[];
  readonly finishReason?: FinishReason;
}

/**
 * Deterministic, offline {@link ModelProvider} (id `'mock'`). Records every
 * request it sees and replays a scripted text response. No network, no real
 * provider keys — the only honest way to exercise the pipeline in CI.
 */
export class MockProvider implements ModelProvider {
  readonly id = 'mock' as const;
  readonly capabilities: readonly Capability[];
  readonly availableModels: readonly ModelInfo[] = [{ id: 'mock-1', contextWindow: 128_000 }];
  readonly isConfigured = true;

  readonly calls: CompletionRequest[] = [];
  readonly embedCalls: EmbeddingRequest[] = [];

  private readonly responder: Responder;
  private readonly embedder: Embedder | undefined;
  private readonly finishReason: FinishReason;

  constructor(opts: MockProviderOptions = {}) {
    this.responder = opts.responder ?? (() => '{}');
    this.embedder = opts.embedder;
    this.capabilities = opts.capabilities ?? [
      'reasoning',
      'coding',
      'summarization',
      'json-mode',
      'function-calling',
      'embedding',
    ];
    this.finishReason = opts.finishReason ?? 'stop';
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    this.calls.push(req);
    const text = this.responder(req);
    if (text.length > 0) {
      yield { type: 'text', delta: text };
    }
    yield {
      type: 'done',
      finishReason: this.finishReason,
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      },
    };
  }

  async embed(req: EmbeddingRequest): Promise<number[][]> {
    this.embedCalls.push(req);
    if (this.embedder) return this.embedder(req);
    return req.input.map(() => [0, 0, 0]);
  }
}

const ALL_POLICIES: readonly RoutingPolicy[] = [
  'reasoning',
  'coding',
  'summarization',
  'vision',
  'embedding',
  'cheap',
];

/**
 * Build an {@link AIRouter} whose every policy resolves to `provider`. Needed
 * because `'mock'` is intentionally absent from the production default chains,
 * so a stock router would never route to it.
 */
export function makeMockRouter(
  provider: MockProvider,
  extra: {
    readonly cache?: ConstructorParameters<typeof AIRouter>[0]['cache'];
    readonly embeddingCache?: ConstructorParameters<typeof AIRouter>[0]['embeddingCache'];
  } = {},
): AIRouter {
  const chains = Object.fromEntries(ALL_POLICIES.map((p) => [p, ['mock'] as const])) as Record<
    RoutingPolicy,
    readonly ['mock']
  >;
  return new AIRouter({
    providers: [provider],
    chains,
    ...(extra.cache && { cache: extra.cache }),
    ...(extra.embeddingCache && { embeddingCache: extra.embeddingCache }),
  });
}
