import type { ChatMessage, CompletionChunk } from '@horizon/ai-router';
import { describe, expect, it, vi } from 'vitest';
import {
  type CompletionRunner,
  applyCompaction,
  buildSummaryNote,
  compactHistory,
  planCompaction,
} from './history-compaction.js';

const sys: ChatMessage = { role: 'system', content: 'SYSTEM' };
const u = (c: string): ChatMessage => ({ role: 'user', content: c });
const a = (c: string): ChatMessage => ({ role: 'assistant', content: c });

/** A mock router whose `complete` yields a fixed summary then a done chunk. */
function mockRouter(summary: string): CompletionRunner & {
  calls: number;
} {
  const runner = {
    calls: 0,
    complete: vi.fn(async function* (): AsyncIterable<CompletionChunk> {
      runner.calls++;
      yield { type: 'text', delta: summary };
      yield { type: 'done', finishReason: 'stop' };
    }),
  };
  return runner as unknown as CompletionRunner & { calls: number };
}

describe('planCompaction (pure)', () => {
  it('keeps all system messages and the recent turns', () => {
    const msgs = [sys, u('q1'), a('a1'), u('q2'), a('a2'), u('q3')];
    const plan = planCompaction(msgs, { keepRecentTurns: 2, triggerTokenBudget: 0 });
    expect(plan.system).toEqual([sys]);
    expect(plan.toKeep).toEqual([a('a2'), u('q3')]);
    expect(plan.toSummarize).toEqual([u('q1'), a('a1'), u('q2')]);
  });

  it('does not compact when under the token budget', () => {
    const msgs = [sys, u('hi'), a('hello'), u('again')];
    const plan = planCompaction(msgs, { keepRecentTurns: 1, triggerTokenBudget: 100_000 });
    expect(plan.shouldCompact).toBe(false);
  });

  it('does not compact when there is nothing older to summarize', () => {
    const msgs = [sys, u('only recent')];
    const plan = planCompaction(msgs, { keepRecentTurns: 4, triggerTokenBudget: 0 });
    expect(plan.toSummarize).toEqual([]);
    expect(plan.shouldCompact).toBe(false);
  });

  it('flags compaction when over budget with older turns present', () => {
    const big = 'x'.repeat(4000);
    const msgs = [sys, a(big), a(big), u('latest')];
    const plan = planCompaction(msgs, { keepRecentTurns: 1, triggerTokenBudget: 100 });
    expect(plan.shouldCompact).toBe(true);
  });
});

describe('applyCompaction / buildSummaryNote (pure)', () => {
  it('assembles system + summary note + kept turns in order', () => {
    const plan = planCompaction([sys, u('q1'), a('a1'), u('q2')], {
      keepRecentTurns: 1,
      triggerTokenBudget: 0,
    });
    const out = applyCompaction(plan, 'SUM');
    expect(out[0]).toEqual(sys);
    expect(out[1]).toEqual(buildSummaryNote('SUM'));
    expect(out[out.length - 1]).toEqual(u('q2'));
  });
});

describe('compactHistory (mocked LLM)', () => {
  it('returns history unchanged when compaction is not worthwhile', async () => {
    const router = mockRouter('unused');
    const msgs = [sys, u('hi')];
    const out = await compactHistory(router, msgs, { triggerTokenBudget: 100_000 });
    expect(out).toEqual(msgs);
    expect(router.calls).toBe(0);
  });

  it('summarizes the oldest turns and keeps the recent ones', async () => {
    const router = mockRouter('CONDENSED');
    const big = 'x'.repeat(4000);
    const msgs = [sys, a(big), a(big), u('latest question')];
    const out = await compactHistory(router, msgs, {
      keepRecentTurns: 1,
      triggerTokenBudget: 100,
    });
    expect(router.calls).toBe(1);
    expect(out[0]).toEqual(sys);
    expect(out[1]).toEqual(buildSummaryNote('CONDENSED'));
    expect(out[out.length - 1]).toEqual(u('latest question'));
    // The two huge assistant turns must be gone, replaced by the summary.
    expect(out).toHaveLength(3);
  });

  it('falls back to the original history if the summary is empty', async () => {
    const router = mockRouter('   ');
    const big = 'x'.repeat(4000);
    const msgs = [sys, a(big), a(big), u('latest')];
    const out = await compactHistory(router, msgs, {
      keepRecentTurns: 1,
      triggerTokenBudget: 100,
    });
    expect(out).toEqual(msgs);
  });
});
