/**
 * Pure backoff + poll-condition helpers shared by `system.retry` and
 * `system.http.poll`. No timers here — just the maths and predicates — so the
 * scheduling logic is fully unit-testable.
 */

export interface BackoffOptions {
  readonly attempts: number;
  readonly baseMs: number;
  readonly factor: number;
  readonly maxDelayMs: number;
  /** 0 = deterministic exponential; 1 = up to ±50% equal jitter. */
  readonly jitter?: number;
}

/** Deterministic (jitter-free) delay before the given 0-based attempt index. */
export function backoffDelay(attempt: number, opts: BackoffOptions): number {
  const raw = opts.baseMs * opts.factor ** Math.max(0, attempt);
  return Math.min(opts.maxDelayMs, Math.round(raw));
}

/**
 * Produce the full delay schedule (one entry per attempt). With `jitter > 0`,
 * each delay is spread using equal jitter via the supplied `rng` (defaults to
 * Math.random) so callers can inject a deterministic generator in tests.
 */
export function computeBackoffSchedule(
  opts: BackoffOptions,
  rng: () => number = Math.random,
): number[] {
  const jitter = Math.min(1, Math.max(0, opts.jitter ?? 0));
  const out: number[] = [];
  for (let i = 0; i < opts.attempts; i++) {
    const base = backoffDelay(i, opts);
    if (jitter === 0) {
      out.push(base);
    } else {
      const half = (base * jitter) / 2;
      out.push(Math.round(base - half + rng() * half * 2));
    }
  }
  return out;
}

export interface PollCondition {
  readonly statusIn?: ReadonlyArray<number>;
  readonly bodyContains?: string;
  readonly bodyRegex?: string;
}

export interface PollResponse {
  readonly status: number;
  readonly body: string;
}

/** True when the response satisfies every provided clause of the condition. */
export function pollConditionMet(res: PollResponse, cond: PollCondition): boolean {
  if (cond.statusIn && !cond.statusIn.includes(res.status)) return false;
  if (cond.bodyContains !== undefined && !res.body.includes(cond.bodyContains)) return false;
  if (cond.bodyRegex !== undefined) {
    let re: RegExp;
    try {
      re = new RegExp(cond.bodyRegex);
    } catch {
      return false;
    }
    if (!re.test(res.body)) return false;
  }
  // An empty condition is considered "met" so a poll without criteria
  // succeeds on its first successful request.
  return true;
}
