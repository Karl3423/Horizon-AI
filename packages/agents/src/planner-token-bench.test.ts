import { createGptTokenCounter } from '@horizon/ai-router';
import { describe, expect, it } from 'vitest';
import { BENCH_CASES, runPlannerTokenBench } from './planner-token-bench.js';

describe('planner token bench (exact gpt-tokenizer)', () => {
  const counter = createGptTokenCounter();
  const result = runPlannerTokenBench(counter);

  it('prints a summary table', () => {
    expect(result.rows).toHaveLength(BENCH_CASES.length);
  });

  it('measures a non-trivial monolith size', () => {
    expect(result.monolithTokens).toBeGreaterThan(1000);
  });

  it('makes every dynamic prompt materially smaller than the monolith', () => {
    for (const row of result.rows) {
      expect(row.dynamicTokens).toBeLessThan(row.monolithTokens);
      // "materially": at least 40% fewer tokens than the full monolith.
      expect(row.savedFraction).toBeGreaterThan(0.4);
    }
  });

  it('saves a large fraction of tokens on average', () => {
    expect(result.averageSavedFraction).toBeGreaterThan(0.5);
  });
});
