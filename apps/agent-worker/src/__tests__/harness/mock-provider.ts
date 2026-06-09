import {
  AIRouter,
  type Capability,
  type CompletionChunk,
  type CompletionRequest,
  type ModelInfo,
  type ModelProvider,
  type RoutingPolicy,
} from '@horizon/ai-router';

export type Responder = (req: CompletionRequest) => string;

export interface MockProviderOptions {
  readonly responder?: Responder;
  readonly capabilities?: readonly Capability[];
  readonly hasImageGeneration?: boolean;
}

/**
 * Deterministic, offline {@link ModelProvider} (id `'mock'`) used to exercise
 * the real agent pipeline in CI without any network or provider keys.
 */
export class MockProvider implements ModelProvider {
  readonly id = 'mock' as const;
  readonly capabilities: readonly Capability[];
  readonly availableModels: readonly ModelInfo[] = [{ id: 'mock-1', contextWindow: 128_000 }];
  readonly isConfigured = true;

  readonly calls: CompletionRequest[] = [];

  private readonly responder: Responder;

  constructor(opts: MockProviderOptions = {}) {
    this.responder = opts.responder ?? (() => '{}');
    this.capabilities = opts.capabilities ?? [
      'reasoning',
      'coding',
      'summarization',
      'json-mode',
      'function-calling',
    ];
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    this.calls.push(req);
    const text = this.responder(req);
    if (text.length > 0) yield { type: 'text', delta: text };
    yield { type: 'done', finishReason: 'stop' };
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

/** {@link AIRouter} whose every policy resolves to the given mock provider. */
export function makeMockRouter(provider: MockProvider): AIRouter {
  const chains = Object.fromEntries(
    ALL_POLICIES.map((p) => [p, ['mock'] as ReadonlyArray<ModelProvider['id']>]),
  ) as Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>>;
  return new AIRouter({ providers: [provider], chains });
}
