import type { Memory, MemoryType } from '@horizon/domain';
import type { UserId } from '@horizon/shared-utils';

export interface MemorySearchResult {
  readonly memory: Memory;
  readonly score: number;
}

export interface MemoryRepositoryPort {
  save(memory: Memory): Promise<void>;
  delete(id: string): Promise<void>;
  search(query: {
    userId: UserId;
    embedding: readonly number[];
    types?: readonly MemoryType[];
    limit?: number;
    maxDistance?: number;
  }): Promise<MemorySearchResult[]>;
}
