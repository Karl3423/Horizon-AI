import type { MemoryRepositoryPort, MemorySearchResult } from '@horizon/application';
import { Memory, type MemoryType } from '@horizon/domain';
import type { MemoryId, UserId } from '@horizon/shared-utils';
import { Prisma, type PrismaClient } from '../client.js';
import { searchMemories, upsertMemoryEmbedding } from '../vector.js';

export class MemoryPortAdapter implements MemoryRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async save(memory: Memory): Promise<void> {
    const data = {
      userId: memory.userId,
      type: memory.type,
      content: memory.content,
      metadata: memory.metadata ? (memory.metadata as Prisma.InputJsonValue) : Prisma.DbNull,
    };
    await this.prisma.memory.upsert({
      where: { id: memory.id },
      create: { id: memory.id, ...data },
      update: data,
    });
    if (memory.embedding) {
      await upsertMemoryEmbedding(this.prisma, memory.id, memory.embedding);
    }
  }

  async delete(id: string): Promise<void> {
    await this.prisma.memory.delete({ where: { id } });
  }

  async search(query: {
    userId: UserId;
    embedding: readonly number[];
    types?: readonly MemoryType[];
    limit?: number;
    maxDistance?: number;
  }): Promise<MemorySearchResult[]> {
    const rows = await searchMemories(this.prisma, {
      userId: query.userId,
      queryEmbedding: query.embedding,
      ...(query.types && { types: query.types }),
      ...(query.limit !== undefined && { limit: query.limit }),
      ...(query.maxDistance !== undefined && { maxDistance: query.maxDistance }),
    });
    return rows.map((r) => ({
      memory: Memory.restore(r.id as MemoryId, {
        userId: r.userId as UserId,
        type: r.type as MemoryType,
        content: r.content,
        metadata: r.metadata as Record<string, unknown> | null,
        embedding: null,
        createdAt: r.createdAt,
        updatedAt: r.createdAt,
      }),
      score: 1 - r.distance,
    }));
  }
}
