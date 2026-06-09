import { describe, expect, it } from 'vitest';
import { InMemoryCompletionCache } from './completion-cache.js';
import { AIRouter } from './router.js';
import { countMessageTokens, trimMessagesToBudget } from './token-budget.js';
import type {
  Capability,
  ChatMessage,
  CompletionChunk,
  CompletionRequest,
  ModelInfo,
  ModelProvider,
} from './types.js';

class ScriptedProvider implements ModelProvider {
  readonly capabilities: readonly Capability[] = ['reasoning'];
  readonly availableModels: readonly ModelInfo[] = [];
  readonly isConfigured = true;
  calls = 0;
  constructor(
    readonly id: ModelProvider['id'],
    private readonly behavior: { throw?: boolean; text?: string } = {},
  ) {}
  async *complete(_req: CompletionRequest): AsyncIterable<CompletionChunk> {
    this.calls++;
    if (this.behavior.throw) throw new Error(`${this.id} is down`);
    yield { type: 'text', delta: this.behavior.text ?? this.id };
    yield { type: 'done', finishReason: 'stop' };
  }
}

async function drainText(stream: AsyncIterable<CompletionChunk>): Promise<string> {
  let t = '';
  for await (const c of stream) if (c.type === 'text') t += c.delta;
  return t;
}

const msgs = (text: string): readonly ChatMessage[] => [{ role: 'user', content: text }];

describe('trimMessagesToBudget — edge cases', () => {
  it('never drops ANY system message, even multiple ones over budget', () => {
    const messages: ChatMessage[] = [
      { role: 'system', content: 'SYS A' },
      { role: 'system', content: 'SYS B' },
      { role: 'assistant', content: 'x'.repeat(400) },
      { role: 'user', content: 'latest' },
    ];
    const trimmed = trimMessagesToBudget(messages, { maxTokens: 1 });
    const systems = trimmed.filter((m) => m.role === 'system');
    expect(systems).toHaveLength(2);
    expect(trimmed.at(-1)!.content).toBe('latest');
  });

  it('protects only the LATEST user turn; older user turns are droppable', () => {
    const big = 'y'.repeat(400);
    const messages: ChatMessage[] = [
      { role: 'system', content: 'SYS' },
      { role: 'user', content: `old user ${big}` },
      { role: 'user', content: 'newest user' },
    ];
    const budget = countMessageTokens(messages[0]!) + countMessageTokens(messages[2]!) + 2;
    const trimmed = trimMessagesToBudget(messages, { maxTokens: budget });
    expect(trimmed.map((m) => m.content)).toEqual(['SYS', 'newest user']);
  });
});

describe('AIRouter — provider failover', () => {
  it('falls over to the next provider when the first throws', async () => {
    const down = new ScriptedProvider('mock', { throw: true });
    const up = new ScriptedProvider('openai', { text: 'served by openai' });
    const router = new AIRouter({
      providers: [down, up],
      chains: { reasoning: ['mock', 'openai'] },
    });
    const text = await drainText(
      router.complete({ policy: 'reasoning' }, { messages: msgs('hi'), temperature: 0 }),
    );
    expect(text).toBe('served by openai');
    expect(down.calls).toBe(1);
    expect(up.calls).toBe(1);
  });

  it('does NOT cache when every provider fails (throws instead)', async () => {
    const down = new ScriptedProvider('mock', { throw: true });
    const cache = new InMemoryCompletionCache();
    const router = new AIRouter({
      providers: [down],
      chains: { reasoning: ['mock'] },
      cache,
    });
    await expect(
      drainText(router.complete({ policy: 'reasoning' }, { messages: msgs('hi'), temperature: 0 })),
    ).rejects.toThrow(/All providers failed/);
    expect(cache.size).toBe(0);
  });
});

describe('AIRouter — completion cache key is provider-agnostic (documented risk)', () => {
  it('a shared cache serves one provider output for a request now routed elsewhere', async () => {
    // Models are not pinned (req.model undefined), so the cache key depends on
    // policy + messages only — not on which physical provider answered. A cache
    // shared across two differently-configured routers therefore replays the
    // FIRST provider's answer for the second. See report recommendation P2.
    const shared = new InMemoryCompletionCache();
    const req: CompletionRequest = { messages: msgs('same'), temperature: 0 };

    const a = new ScriptedProvider('mock', { text: 'ANSWER-FROM-A' });
    const routerA = new AIRouter({
      providers: [a],
      chains: { reasoning: ['mock'] },
      cache: shared,
    });
    expect(await drainText(routerA.complete({ policy: 'reasoning' }, req))).toBe('ANSWER-FROM-A');

    const b = new ScriptedProvider('openai', { text: 'ANSWER-FROM-B' });
    const routerB = new AIRouter({
      providers: [b],
      chains: { reasoning: ['openai'] },
      cache: shared,
    });
    const fromB = await drainText(routerB.complete({ policy: 'reasoning' }, req));

    expect(fromB).toBe('ANSWER-FROM-A'); // B's provider was never consulted
    expect(b.calls).toBe(0);
  });
});
