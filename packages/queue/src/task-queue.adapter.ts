import type { Queue } from 'bullmq';
import type { TaskQueuePort } from '@horizon/application';
import type { TaskId } from '@horizon/shared-utils';
import type { AgentTaskJobData } from './queues.js';

export class BullTaskQueueAdapter implements TaskQueuePort {
  constructor(private readonly queue: Queue<AgentTaskJobData>) {}

  async enqueueTask(input: {
    taskId: TaskId;
    priority?: number;
    delayMs?: number;
  }): Promise<void> {
    await this.queue.add(
      'execute',
      { taskId: input.taskId, enqueuedAt: new Date().toISOString() },
      {
        jobId: input.taskId,
        ...(input.priority !== undefined && { priority: input.priority }),
        ...(input.delayMs !== undefined && { delay: input.delayMs }),
      },
    );
  }

  async cancelTask(taskId: TaskId): Promise<void> {
    const job = await this.queue.getJob(taskId);
    if (!job) return;
    if (await job.isActive()) {
      await job.moveToFailed(new Error('Cancelled by user'), 'manual');
      return;
    }
    await job.remove();
  }
}
