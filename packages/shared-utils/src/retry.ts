import { sleep } from './async.js';

export interface RetryOptions {
  readonly maxAttempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly factor: number;
  readonly jitter: boolean;
  readonly retryOn?: (error: unknown, attempt: number) => boolean;
  readonly onRetry?: (error: unknown, attempt: number, nextDelayMs: number) => void;
  readonly signal?: AbortSignal;
}

const DEFAULTS: RetryOptions = {
  maxAttempts: 4,
  baseDelayMs: 200,
  maxDelayMs: 8_000,
  factor: 2,
  jitter: true,
};

export async function retry<T>(
  fn: (attempt: number) => Promise<T>,
  options: Partial<RetryOptions> = {},
): Promise<T> {
  const opts: RetryOptions = { ...DEFAULTS, ...options };
  let lastError: unknown;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      return await fn(attempt);
    } catch (e) {
      lastError = e;
      if (attempt >= opts.maxAttempts) break;
      if (opts.retryOn && !opts.retryOn(e, attempt)) break;
      const exp = opts.baseDelayMs * opts.factor ** (attempt - 1);
      const capped = Math.min(exp, opts.maxDelayMs);
      const delay = opts.jitter ? Math.floor(capped * (0.5 + Math.random())) : capped;
      opts.onRetry?.(e, attempt, delay);
      await sleep(delay, opts.signal);
    }
  }
  throw lastError;
}

/**
 * Simple circuit breaker — opens after N consecutive failures,
 * half-open after cooldown, closes on first success.
 */
export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private state: 'closed' | 'open' | 'half-open' = 'closed';

  constructor(
    private readonly threshold = 5,
    private readonly cooldownMs = 30_000,
  ) {}

  get currentState(): 'closed' | 'open' | 'half-open' {
    if (this.state === 'open' && this.openedAt !== null) {
      if (Date.now() - this.openedAt >= this.cooldownMs) {
        this.state = 'half-open';
      }
    }
    return this.state;
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const s = this.currentState;
    if (s === 'open') throw new Error('CircuitBreaker open');
    try {
      const result = await fn();
      this.failures = 0;
      this.state = 'closed';
      this.openedAt = null;
      return result;
    } catch (e) {
      this.failures += 1;
      if (this.failures >= this.threshold) {
        this.state = 'open';
        this.openedAt = Date.now();
      }
      throw e;
    }
  }
}
