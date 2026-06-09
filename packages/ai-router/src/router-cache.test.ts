import { describe, expect, it } from 'vitest';
import { InMemoryCompletionCache } from './completion-cache.js';
import { InMemoryEmbeddingCache } from './embedding-cache.js';
import { AIRouter } from './router.js';
import type {
  Capability,
  ChatMessage,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelInfo,
  ModelProvider,
} from './types.js';

class MockProvider implements ModelProvider {
  readonly id = 'mock' as const;
  readonly capabilities: readonly Capability[] = ['reasoning', 'embedding'];
  readonly availableModels: readonly ModelInfo[] = [];
  readonly isConfigured = true;
  completeCalls = 0;
  embedCalls = 0;

  async *complete(_req: CompletionRequest): AsyncIterable<CompletionChunk> {
    this.completeCalls++;
    yield { type: 'text', delta: 'hello ' };
    yield { type: 'text', delta: 'world' };
    yield {
      type: 'done',
      finishReason: 'stop',
      usage: { promptTokens: 3, completionTokens: 2, totalTokens: 5 },
    };
  }

  async embed(req: EmbeddingRequest): Promise<number[][]> {
    this.embedCalls++;
    return req.input.map((_s, i) => [i, i + 1, i + 2]);
  }
}

async function drain(stream: AsyncIterable<CompletionChunk>): Promise<CompletionChunk[]> {
  const out: CompletionChunk[] = [];
  for await (const c of stream) out.push(c);
  return out;
}

const msgs = (text: string): readonly ChatMessage[] => [{ role: 'user', content: text }];

function makeRouter(provider: MockProvider, withCache: boolean) {
  return new AIRouter({
    providers: [provider],
    chains: { reasoning: ['mock'], embedding: ['mock'] },
    ...(withCache ? { cache: new InMemoryCompletionCache() } : {}),
  });
}

describe('complete cache — hit/miss', () => {
  it('serves a second identical call from cache (no second provider call)', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, true);
    const req: CompletionRequest = { messages: msgs('hi'), temperature: 0 };

    const first = await drain(router.complete({ policy: 'reasoning' }, req));
    const second = await drain(router.complete({ policy: 'reasoning' }, req));

    expect(provider.completeCalls).toBe(1);
    expect(second).toEqual(first);
    expect(second).toHaveLength(3);
  });

  it('misses for a different request (calls the provider again)', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, true);

    await drain(router.complete({ policy: 'reasoning' }, { messages: msgs('a'), temperature: 0 }));
    await drain(router.complete({ policy: 'reasoning' }, { messages: msgs('b'), temperature: 0 }));

    expect(provider.completeCalls).toBe(2);
  });

  it('does not cache when no cache is configured', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, false);
    const req: CompletionRequest = { messages: msgs('hi'), temperature: 0 };

    await drain(router.complete({ policy: 'reasoning' }, req));
    await drain(router.complete({ policy: 'reasoning' }, req));

    expect(provider.completeCalls).toBe(2);
  });
});

describe('complete cache — temperature gating', () => {
  it('skips caching when temperature > 0 by default', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, true);
    const req: CompletionRequest = { messages: msgs('hi'), temperature: 0.7 };

    await drain(router.complete({ policy: 'reasoning' }, req));
    await drain(router.complete({ policy: 'reasoning' }, req));

    expect(provider.completeCalls).toBe(2);
  });

  it('caches a hot call when explicitly allowed', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, true);
    const req: CompletionRequest = { messages: msgs('hi'), temperature: 0.7 };

    await drain(
      router.complete({ policy: 'reasoning' }, req, { allowCacheForNonZeroTemperature: true }),
    );
    await drain(
      router.complete({ policy: 'reasoning' }, req, { allowCacheForNonZeroTemperature: true }),
    );

    expect(provider.completeCalls).toBe(1);
  });

  it('bypassCache forces a fresh provider call', async () => {
    const provider = new MockProvider();
    const router = makeRouter(provider, true);
    const req: CompletionRequest = { messages: msgs('hi'), temperature: 0 };

    await drain(router.complete({ policy: 'reasoning' }, req));
    await drain(router.complete({ policy: 'reasoning' }, req, { bypassCache: true }));

    expect(provider.completeCalls).toBe(2);
  });
});

describe('embed cache', () => {
  it('serves a second identical embed from cache', async () => {
    const provider = new MockProvider();
    const router = new AIRouter({
      providers: [provider],
      chains: { embedding: ['mock'] },
      embeddingCache: new InMemoryEmbeddingCache(),
    });
    const req: EmbeddingRequest = { input: ['one', 'two'] };

    const first = await router.embed({ policy: 'embedding' }, req);
    const second = await router.embed({ policy: 'embedding' }, req);

    expect(provider.embedCalls).toBe(1);
    expect(second).toEqual(first);
  });

  it('misses for different inputs', async () => {
    const provider = new MockProvider();
    const router = new AIRouter({
      providers: [provider],
      chains: { embedding: ['mock'] },
      embeddingCache: new InMemoryEmbeddingCache(),
    });

    await router.embed({ policy: 'embedding' }, { input: ['one'] });
    await router.embed({ policy: 'embedding' }, { input: ['two'] });

    expect(provider.embedCalls).toBe(2);
  });

  it('does not cache when no embedding cache is configured', async () => {
    const provider = new MockProvider();
    const router = new AIRouter({ providers: [provider], chains: { embedding: ['mock'] } });
    const req: EmbeddingRequest = { input: ['one'] };

    await router.embed({ policy: 'embedding' }, req);
    await router.embed({ policy: 'embedding' }, req);

    expect(provider.embedCalls).toBe(2);
  });
});
