import { defineTool } from '@horizon/tool-framework';
import { type EgressGuardOptions, assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';
import {
  type BackoffOptions,
  type PollCondition,
  backoffDelay,
  pollConditionMet,
} from './poll-utils.js';

const ConditionSchema = z
  .object({
    statusIn: z.array(z.number().int()).max(50).optional(),
    bodyContains: z.string().max(5000).optional(),
    bodyRegex: z.string().max(5000).optional(),
  })
  .strict();

const Input = z
  .object({
    url: z.string().url(),
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'HEAD']).default('GET'),
    headers: z.record(z.string(), z.string()).default({}),
    body: z.string().max(1_000_000).optional(),
    condition: ConditionSchema.default({ statusIn: [200] }),
    maxAttempts: z.number().int().min(1).max(100).default(10),
    baseMs: z.number().int().min(0).max(600_000).default(1000),
    factor: z.number().min(1).max(10).default(1.5),
    maxDelayMs: z.number().int().min(0).max(600_000).default(30_000),
    timeoutMs: z.number().int().positive().max(60_000).default(15_000),
    maxBytes: z.number().int().positive().max(5_000_000).default(200_000),
    allowlist: z.array(z.string()).max(50).optional(),
  })
  .strict();

const Output = z
  .object({
    success: z.boolean(),
    attempts: z.number().int().nonnegative(),
    status: z.number().int().nullable(),
    body: z.string(),
    elapsedMs: z.number().int().nonnegative(),
  })
  .strict();

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export const HttpPollTool = defineTool({
  id: 'system.http.poll',
  name: 'HTTP Poll',
  description:
    'Polls a URL until a success condition is met or `maxAttempts` is reached, sleeping with exponential backoff between attempts. The condition can match `statusIn`, `bodyContains`, and/or `bodyRegex`. Every request passes through the SSRF/egress guard (loopback/private ranges blocked unless allowlisted). Returns whether it succeeded plus the final status/body.',
  category: 'system',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['network.egress'],
  async execute(ctx, input) {
    const guard: EgressGuardOptions = input.allowlist ? { allowlist: input.allowlist } : {};
    const backoff: BackoffOptions = {
      attempts: input.maxAttempts,
      baseMs: input.baseMs,
      factor: input.factor,
      maxDelayMs: input.maxDelayMs,
    };
    const condition: PollCondition = input.condition;
    const started = Date.now();

    let attempts = 0;
    let lastStatus: number | null = null;
    let lastBody = '';

    for (let i = 0; i < input.maxAttempts; i++) {
      if (ctx.signal?.aborted) break;
      attempts += 1;
      const url = assertEgressAllowed(input.url, guard);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), input.timeoutMs);
      try {
        const init: RequestInit = {
          method: input.method,
          headers: input.headers,
          signal: controller.signal,
          ...(input.body !== undefined && input.method !== 'GET' && input.method !== 'HEAD'
            ? { body: input.body }
            : {}),
        };
        const res = await fetch(url, init);
        lastStatus = res.status;
        lastBody = (await res.text()).slice(0, input.maxBytes);
      } catch (err) {
        lastBody = `request failed: ${(err as Error).message}`;
        lastStatus = null;
      } finally {
        clearTimeout(timer);
      }

      if (
        lastStatus !== null &&
        pollConditionMet({ status: lastStatus, body: lastBody }, condition)
      ) {
        return {
          success: true,
          attempts,
          status: lastStatus,
          body: lastBody,
          elapsedMs: Date.now() - started,
        };
      }

      if (i < input.maxAttempts - 1) {
        await sleep(backoffDelay(i, backoff), ctx.signal);
      }
    }

    return {
      success: false,
      attempts,
      status: lastStatus,
      body: lastBody,
      elapsedMs: Date.now() - started,
    };
  },
});
