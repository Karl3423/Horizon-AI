import { describe, expect, it } from 'vitest';
import { createGptTokenCounter } from './gpt-token-counter.js';
import { estimateTokens } from './tokens.js';

describe('createGptTokenCounter', () => {
  const count = createGptTokenCounter();

  it('returns 0 for empty input', () => {
    expect(count('')).toBe(0);
  });

  it('produces plausible exact counts for short English text', () => {
    // "Hello world" is a handful of BPE tokens, never as many as characters.
    const n = count('Hello world');
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan('Hello world'.length);
  });

  it('grows monotonically with longer text', () => {
    const short = count('The quick brown fox.');
    const long = count('The quick brown fox jumps over the lazy dog, again and again.');
    expect(long).toBeGreaterThan(short);
  });

  it('stays in the same ballpark as the chars/4 heuristic for prose', () => {
    const text = 'Horizon AI plans and executes multi-step tasks in an isolated workspace. '.repeat(
      20,
    );
    const exact = count(text);
    const approx = estimateTokens(text);
    // Both should agree to within a factor of two for ordinary prose.
    expect(exact).toBeGreaterThan(approx / 2);
    expect(exact).toBeLessThan(approx * 2);
  });

  it('honours a custom counting function', () => {
    const counter = createGptTokenCounter({ count: () => 42 });
    expect(counter('anything at all')).toBe(42);
    expect(counter('')).toBe(0);
  });
});
