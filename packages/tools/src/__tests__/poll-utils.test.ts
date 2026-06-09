import { describe, expect, it } from 'vitest';
import { backoffDelay, computeBackoffSchedule, pollConditionMet } from '../system/poll-utils.js';

describe('backoffDelay', () => {
  it('grows exponentially and clamps at maxDelayMs', () => {
    const opts = { attempts: 5, baseMs: 100, factor: 2, maxDelayMs: 500 };
    expect(backoffDelay(0, opts)).toBe(100);
    expect(backoffDelay(1, opts)).toBe(200);
    expect(backoffDelay(2, opts)).toBe(400);
    expect(backoffDelay(3, opts)).toBe(500); // clamped (800 -> 500)
  });
});

describe('computeBackoffSchedule', () => {
  it('is deterministic without jitter', () => {
    const schedule = computeBackoffSchedule({
      attempts: 4,
      baseMs: 100,
      factor: 2,
      maxDelayMs: 10_000,
    });
    expect(schedule).toEqual([100, 200, 400, 800]);
  });

  it('applies bounded equal jitter with an injected rng', () => {
    // rng=0 -> lower bound, rng=1 -> upper bound (±50% of base when jitter=1).
    const lower = computeBackoffSchedule(
      { attempts: 1, baseMs: 100, factor: 2, maxDelayMs: 10_000, jitter: 1 },
      () => 0,
    );
    const upper = computeBackoffSchedule(
      { attempts: 1, baseMs: 100, factor: 2, maxDelayMs: 10_000, jitter: 1 },
      () => 1,
    );
    expect(lower[0]).toBe(50);
    expect(upper[0]).toBe(150);
  });
});

describe('pollConditionMet', () => {
  it('matches status, body substring, and regex', () => {
    expect(pollConditionMet({ status: 200, body: 'done' }, { statusIn: [200] })).toBe(true);
    expect(pollConditionMet({ status: 500, body: 'err' }, { statusIn: [200] })).toBe(false);
    expect(pollConditionMet({ status: 200, body: 'state=ready' }, { bodyContains: 'ready' })).toBe(
      true,
    );
    expect(pollConditionMet({ status: 200, body: 'x=42' }, { bodyRegex: 'x=\\d+' })).toBe(true);
    expect(pollConditionMet({ status: 200, body: 'x=ab' }, { bodyRegex: 'x=\\d+' })).toBe(false);
  });

  it('treats an empty condition as met', () => {
    expect(pollConditionMet({ status: 204, body: '' }, {})).toBe(true);
  });
});
