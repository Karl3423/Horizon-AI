import type { Task } from '@horizon/domain';
import type { TaskId, UserId } from '@horizon/shared-utils';

export interface TaskRepositoryPort {
  findById(id: TaskId): Promise<Task | null>;
  listForUser(userId: UserId, opts?: { limit?: number; cursor?: string }): Promise<Task[]>;
  save(task: Task): Promise<void>;
}
