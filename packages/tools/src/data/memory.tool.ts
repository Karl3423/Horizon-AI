import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  operation: z.enum(['recall', 'remember', 'forget']),
  query: z.string().optional(),
  content: z.string().optional(),
  type: z.enum(['session', 'chat', 'task', 'knowledge', 'preference']).optional(),
  memoryId: z.string().optional(),
  limit: z.number().int().positive().max(20).default(5),
});

const Output = z.object({
  operation: z.string(),
  hits: z
    .array(
      z.object({
        id: z.string(),
        content: z.string(),
        type: z.string(),
        score: z.number(),
      }),
    )
    .optional(),
  storedId: z.string().optional(),
  ok: z.boolean(),
});

import type { UserId } from '@horizon/shared-utils';

export interface MemoryToolDeps {
  recall(input: { query: string; limit: number; userId: UserId }): Promise<
    Array<{ id: string; content: string; type: string; score: number }>
  >;
  remember(input: {
    content: string;
    type: 'session' | 'chat' | 'task' | 'knowledge' | 'preference';
    userId: UserId;
  }): Promise<{ id: string }>;
  forget(id: string): Promise<void>;
}

export function makeMemoryTool(deps: MemoryToolDeps) {
  return defineTool({
    id: 'data.memory',
    name: 'Long-Term Memory',
    description: 'Stores, retrieves or forgets long-term memories using vector search.',
    category: 'data',
    inputSchema: Input,
    outputSchema: Output,
    permissions: ['memory.read', 'memory.write'],
    async execute(ctx, input) {
      if (input.operation === 'recall') {
        if (!input.query) throw new Error('query is required for recall');
        const hits = await deps.recall({
          query: input.query,
          limit: input.limit,
          userId: ctx.userId,
        });
        return { operation: 'recall', hits, ok: true };
      }
      if (input.operation === 'remember') {
        if (!input.content) throw new Error('content is required for remember');
        const res = await deps.remember({
          content: input.content,
          type: input.type ?? 'knowledge',
          userId: ctx.userId,
        });
        return { operation: 'remember', storedId: res.id, ok: true };
      }
      if (input.operation === 'forget') {
        if (!input.memoryId) throw new Error('memoryId is required for forget');
        await deps.forget(input.memoryId);
        return { operation: 'forget', ok: true };
      }
      throw new Error(`Unknown operation: ${input.operation}`);
    },
  });
}
