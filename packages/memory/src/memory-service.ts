import type { AIRouter } from '@horizon/ai-router';
import type { MemoryRepositoryPort } from '@horizon/application';
import type { MemoryType } from '@horizon/domain';
import { Memory } from '@horizon/domain';
import type { UserId } from '@horizon/shared-utils';

/**
 * High-level facade for writing memories. Embeds & stores in one call.
 */
export class MemoryService {
  constructor(
    private readonly memory: MemoryRepositoryPort,
    private readonly aiRouter: AIRouter,
  ) {}

  async remember(input: {
    userId: UserId;
    type: MemoryType;
    content: string;
    metadata?: Record<string, unknown>;
  }): Promise<Memory> {
    const [embedding] = await this.aiRouter.embed(
      { policy: 'embedding' },
      { input: [input.content] },
    );
    const mem = Memory.create({
      userId: input.userId,
      type: input.type,
      content: input.content,
      metadata: input.metadata ?? null,
      ...(embedding && { embedding }),
    });
    await this.memory.save(mem);
    return mem;
  }

  async forget(id: string): Promise<void> {
    await this.memory.delete(id);
  }
}
