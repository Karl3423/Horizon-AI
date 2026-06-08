import type { PrismaClient } from '../client.js';

export class FileRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: {
    id: string;
    ownerId: string;
    name: string;
    mime: string;
    sizeBytes: bigint | number;
    sha256: string;
    storageKey: string;
    isPublic?: boolean;
  }) {
    return this.prisma.file.create({
      data: {
        id: data.id,
        ownerId: data.ownerId,
        name: data.name,
        mime: data.mime,
        sizeBytes: BigInt(data.sizeBytes),
        sha256: data.sha256,
        storageKey: data.storageKey,
        isPublic: data.isPublic ?? false,
      },
    });
  }

  findById(id: string) {
    return this.prisma.file.findUnique({ where: { id } });
  }

  findBySha256(sha256: string, ownerId: string) {
    return this.prisma.file.findFirst({ where: { sha256, ownerId } });
  }

  listForUser(userId: string, opts: { limit?: number; cursor?: string } = {}) {
    return this.prisma.file.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'desc' },
      take: opts.limit ?? 50,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
  }

  delete(id: string) {
    return this.prisma.file.delete({ where: { id } });
  }

  attachToTask(taskId: string, fileId: string, kind = 'output') {
    return this.prisma.taskFile.create({
      data: { taskId, fileId, kind },
    });
  }
}
