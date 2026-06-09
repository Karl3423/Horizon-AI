import { defineTool } from '@horizon/tool-framework';
import { assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';
import { evalCondition, expandMap } from './workflow-utils.js';

export const DelayTool = defineTool({
  id: 'system.delay',
  name: 'Delay',
  description:
    'Pauses execution for `ms` milliseconds (capped at 5 minutes). Useful for rate-limiting, polling backoff, or sequencing workflow steps. Aborts early if the task is cancelled.',
  category: 'system',
  inputSchema: z
    .object({
      ms: z.number().int().nonnegative().max(300_000),
      reason: z.string().max(200).optional(),
    })
    .strict(),
  outputSchema: z.object({ waitedMs: z.number().int().nonnegative() }).strict(),
  permissions: [],
  async execute(ctx, input) {
    const start = Date.now();
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, input.ms);
      ctx.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
    return { waitedMs: Date.now() - start };
  },
});

export const BranchTool = defineTool({
  id: 'system.branch',
  name: 'Branch / Condition',
  description:
    'Evaluates a simple condition (`left op right`, e.g. eq/ne/gt/contains/truthy) and returns the boolean result plus a chosen value (`whenTrue`/`whenFalse`). A control-flow primitive for conditional workflows.',
  category: 'system',
  inputSchema: z
    .object({
      left: z.unknown(),
      op: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'truthy', 'falsy']),
      right: z.unknown().optional(),
      whenTrue: z.unknown().optional(),
      whenFalse: z.unknown().optional(),
    })
    .strict(),
  outputSchema: z.object({ result: z.boolean(), value: z.unknown() }).strict(),
  permissions: [],
  async execute(_ctx, input) {
    const result = evalCondition(input.left, input.op, input.right);
    const hasBranches = input.whenTrue !== undefined || input.whenFalse !== undefined;
    const value = hasBranches ? (result ? input.whenTrue : input.whenFalse) : result;
    return { result, value: value ?? null };
  },
});

export const MapTool = defineTool({
  id: 'system.map',
  name: 'Map / Foreach',
  description:
    'Fan-out (foreach) descriptor: expands an `items` array into one concrete input per item by substituting `{{item}}`, `{{item.field}}`, and `{{index}}` into an input `template`. Returns the materialized inputs (and optional `toolId`) for the orchestrator to run.',
  category: 'system',
  inputSchema: z
    .object({
      items: z.array(z.unknown()).max(10_000),
      template: z.unknown(),
      toolId: z.string().max(200).optional(),
    })
    .strict(),
  outputSchema: z
    .object({
      toolId: z.string().nullable(),
      count: z.number().int().nonnegative(),
      inputs: z.array(z.unknown()),
    })
    .strict(),
  permissions: [],
  async execute(_ctx, input) {
    const inputs = expandMap(input.items, input.template);
    return { toolId: input.toolId ?? null, count: inputs.length, inputs };
  },
});

export const WebhookTool = defineTool({
  id: 'system.webhook',
  name: 'Webhook / Notify',
  description:
    'Sends a notification by POSTing (or another method) a JSON or text payload to a URL. The target passes through the SSRF/egress guard (loopback/private ranges blocked unless allowlisted).',
  category: 'system',
  inputSchema: z
    .object({
      url: z.string().url(),
      method: z.enum(['POST', 'PUT', 'PATCH']).default('POST'),
      payload: z.unknown().optional(),
      text: z.string().max(1_000_000).optional(),
      headers: z.record(z.string(), z.string()).default({}),
      allowlist: z.array(z.string()).max(50).optional(),
      timeoutMs: z.number().int().positive().max(60_000).default(15_000),
    })
    .strict(),
  outputSchema: z
    .object({
      status: z.number().int(),
      ok: z.boolean(),
      body: z.string(),
    })
    .strict(),
  permissions: ['network.egress'],
  async execute(_ctx, input) {
    const url = assertEgressAllowed(
      input.url,
      input.allowlist ? { allowlist: input.allowlist } : {},
    );
    const isJson = input.text === undefined;
    const body = isJson ? JSON.stringify(input.payload ?? {}) : input.text!;
    const headers: Record<string, string> = {
      'content-type': isJson ? 'application/json' : 'text/plain; charset=utf-8',
      ...input.headers,
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    try {
      const res = await fetch(url, {
        method: input.method,
        headers,
        body,
        signal: controller.signal,
      });
      const text = (await res.text()).slice(0, 10_000);
      return { status: res.status, ok: res.ok, body: text };
    } finally {
      clearTimeout(timer);
    }
  },
});
