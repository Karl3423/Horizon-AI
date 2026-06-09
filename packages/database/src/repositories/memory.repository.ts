import type { Prisma, PrismaClient } from '../client.js';
import { type MemoryRecord, searchMemories, upsertMemoryEmbedding } from '../vector.js';

type MemoryType = 'session' | 'chat' | 'task' | 'knowledge' | 'preference';

export class MemoryRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: {
    id: string;
    userId: string;
    type: MemoryType;
    content: string;
    metadata?: Prisma.JsonValue;
    embedding?: readonly number[];
  }) {
    const record = await this.prisma.memory.create({
      data: {
        id: data.id,
        userId: data.userId,
        type: data.type,
        content: data.content,
        metadata: data.metadata as Prisma.InputJsonValue | undefined,
      },
    });
    if (data.embedding) {
      await upsertMemoryEmbedding(this.prisma, data.id, data.embedding);
    }
    return record;
  }

  search(params: {
    userId: string;
    queryEmbedding: readonly number[];
    types?: readonly MemoryType[];
    limit?: number;
    maxDistance?: number;
  }): Promise<MemoryRecord[]> {
    return searchMemories(this.prisma, params);
  }

  listForUser(userId: string, type?: MemoryType, limit = 100) {
    return this.prisma.memory.findMany({
      where: { userId, ...(type && { type }) },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  delete(id: string) {
    return this.prisma.memory.delete({ where: { id } });
  }
}
