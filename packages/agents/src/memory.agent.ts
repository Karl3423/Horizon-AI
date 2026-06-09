import type { AIRouter } from '@horizon/ai-router';
import type { MemoryType } from '@horizon/domain';
import type { MemoryService, RagPipeline } from '@horizon/memory';
import type { UserId } from '@horizon/shared-utils';
import { z } from 'zod';
import { PROMPTS } from './prompts.js';
import { collectCompletion, tryParseJson } from './stream-utils.js';

const ClassifySchema = z.object({
  type: z.enum(['session', 'chat', 'task', 'knowledge', 'preference']),
  shouldStore: z.boolean(),
  rationale: z.string().optional(),
});

export class MemoryAgent {
  constructor(
    private readonly aiRouter: AIRouter,
    private readonly memoryService: MemoryService,
    private readonly rag: RagPipeline,
  ) {}

  async store(input: {
    userId: UserId;
    content: string;
    metadata?: Record<string, unknown>;
  }): Promise<{
    stored: boolean;
    type: MemoryType | null;
  }> {
    const stream = this.aiRouter.complete(
      { policy: 'cheap' },
      {
        messages: [
          { role: 'system', content: PROMPTS.memory },
          {
            role: 'user',
            content: `Classify this piece of information and decide if it should be persisted:
${input.content}

Return JSON {"type": one of session|chat|task|knowledge|preference, "shouldStore": boolean, "rationale": string}`,
          },
        ],
        jsonMode: true,
        maxTokens: 300,
        temperature: 0,
      },
    );
    const r = await collectCompletion(stream);
    const parsed = tryParseJson(r.text);
    const validated = ClassifySchema.safeParse(parsed);
    if (!validated.success || !validated.data.shouldStore) return { stored: false, type: null };
    await this.memoryService.remember({
      userId: input.userId,
      type: validated.data.type,
      content: input.content,
      ...(input.metadata && { metadata: input.metadata }),
    });
    return { stored: true, type: validated.data.type };
  }

  async recall(input: { userId: UserId; query: string; limit?: number }) {
    return await this.rag.retrieve({
      userId: input.userId,
      query: input.query,
      ...(input.limit && { limit: input.limit }),
    });
  }
}
