import type { File } from '@horizon/domain';
import type { FileId, UserId } from '@horizon/shared-utils';

export type FileSourceFilter = 'all' | 'generated' | 'uploaded';

export interface FileRepositoryPort {
  findById(id: FileId): Promise<File | null>;
  listForUser(
    userId: UserId,
    opts?: { limit?: number; cursor?: string; source?: FileSourceFilter },
  ): Promise<File[]>;
  save(file: File): Promise<void>;
  delete(id: FileId): Promise<void>;
}
