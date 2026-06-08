import type { FileRepositoryPort, FileSourceFilter } from '@horizon/application';
import { File } from '@horizon/domain';
import type { FileId, UserId } from '@horizon/shared-utils';
import type { PrismaClient } from '../client.js';

export class FilePortAdapter implements FileRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: FileId): Promise<File | null> {
    const row = await this.prisma.file.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async listForUser(
    userId: UserId,
    opts: { limit?: number; cursor?: string; source?: FileSourceFilter } = {},
  ): Promise<File[]> {
    const where: { ownerId: string; taskUses?: { some: object } | { none: object } } = {
      ownerId: userId,
    };
    if (opts.source === 'generated') {
      where.taskUses = { some: {} };
    } else if (opts.source === 'uploaded') {
      where.taskUses = { none: {} };
    }
    const rows = await this.prisma.file.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: opts.limit ?? 50,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
    return rows.map(toDomain);
  }

  async save(file: File): Promise<void> {
    const data = {
      ownerId: file.ownerId,
      name: file.name,
      mime: file.mime,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      storageKey: file.storageKey,
      isPublic: file.isPublic,
    };
    await this.prisma.file.upsert({
      where: { id: file.id },
      create: { id: file.id, ...data, createdAt: file.createdAt },
      update: data,
    });
  }

  async delete(id: FileId): Promise<void> {
    await this.prisma.file.delete({ where: { id } });
  }
}

function toDomain(row: {
  id: string;
  ownerId: string;
  name: string;
  mime: string;
  sizeBytes: number | bigint;
  sha256: string;
  storageKey: string;
  isPublic: boolean;
  createdAt: Date;
}): File {
  return File.restore(row.id as FileId, {
    ownerId: row.ownerId as UserId,
    name: row.name,
    mime: row.mime,
    sizeBytes: Number(row.sizeBytes),
    sha256: row.sha256,
    storageKey: row.storageKey,
    isPublic: row.isPublic,
    createdAt: row.createdAt,
  });
}
