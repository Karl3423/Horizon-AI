import { Queue, Worker, type JobsOptions, type Processor } from 'bullmq';
import type { Redis } from 'ioredis';
import type { TaskId } from '@horizon/shared-utils';

export const QUEUE_NAMES = {
  agentTasks: 'agent-tasks',
  memoryIndex: 'memory-index',
  fileGenerated: 'file-generated',
  sandboxCleanup: 'sandbox-cleanup',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface AgentTaskJobData {
  readonly taskId: TaskId;
  readonly enqueuedAt: string;
}

export interface MemoryIndexJobData {
  readonly memoryId: string;
}

export interface FileGeneratedJobData {
  readonly fileId: string;
  readonly taskId: TaskId;
}

export interface SandboxCleanupJobData {
  readonly sandboxId: string;
  readonly reason: string;
}

const DEFAULT_JOB_OPTS: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1_000 },
  removeOnComplete: { age: 24 * 3600, count: 5_000 },
  removeOnFail: { age: 7 * 24 * 3600, count: 1_000 },
};

export function createQueue<T>(name: QueueName, connection: Redis): Queue<T> {
  return new Queue<T>(name, { connection, defaultJobOptions: DEFAULT_JOB_OPTS });
}

export function createWorker<T>(
  name: QueueName,
  connection: Redis,
  processor: Processor<T>,
  opts: { concurrency?: number; lockDuration?: number } = {},
): Worker<T> {
  return new Worker<T>(name, processor, {
    connection,
    concurrency: opts.concurrency ?? 4,
    lockDuration: opts.lockDuration ?? 60_000,
  });
}
