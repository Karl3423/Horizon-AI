import type { TaskId } from '@horizon/shared-utils';

export interface QueueJob<T = unknown> {
  readonly id: string;
  readonly payload: T;
  readonly attempt: number;
}

export interface TaskQueuePort {
  /** Enqueue a Task for the agent runtime to execute. */
  enqueueTask(input: { taskId: TaskId; priority?: number; delayMs?: number }): Promise<void>;
  /** Cancel a queued task. */
  cancelTask(taskId: TaskId): Promise<void>;
}
