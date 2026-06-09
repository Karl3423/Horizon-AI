import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { type BackoffOptions, computeBackoffSchedule } from './poll-utils.js';

const Input = z
  .object({
    attempts: z.number().int().min(1).max(100).default(3),
    baseMs: z.number().int().min(0).max(600_000).default(500),
    factor: z.number().min(1).max(10).default(2),
    maxDelayMs: z.number().int().min(0).max(3_600_000).default(30_000),
    jitter: z.number().min(0).max(1).default(0),
  })
  .strict();

const Output = z
  .object({
    attempts: z.number().int().nonnegative(),
    delaysMs: z.array(z.number().int().nonnegative()),
    totalDelayMs: z.number().int().nonnegative(),
    strategy: z.string(),
  })
  .strict();

export const RetryTool = defineTool({
  id: 'system.retry',
  name: 'Retry / Backoff Schedule',
  description:
    'Computes an exponential backoff retry schedule (a descriptor — it does not execute anything). Returns the per-attempt delays in milliseconds and their total, given attempts/baseMs/factor/maxDelayMs/jitter. Use to configure how an orchestrator should retry a flaky step.',
  category: 'system',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const opts: BackoffOptions = {
      attempts: input.attempts,
      baseMs: input.baseMs,
      factor: input.factor,
      maxDelayMs: input.maxDelayMs,
      jitter: input.jitter,
    };
    const delaysMs = computeBackoffSchedule(opts);
    const totalDelayMs = delaysMs.reduce((a, b) => a + b, 0);
    return {
      attempts: input.attempts,
      delaysMs,
      totalDelayMs,
      strategy: `exponential(base=${input.baseMs}ms, factor=${input.factor}, max=${input.maxDelayMs}ms, jitter=${input.jitter})`,
    };
  },
});
