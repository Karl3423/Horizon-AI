import {
  type AppError,
  ForbiddenError,
  NotFoundError,
  type Result,
  type TaskId,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { TaskPolicy } from '../../policies/task.policy.js';
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { TaskQueuePort } from '../../ports/task-queue.port.js';
import type { TaskRepositoryPort } from '../../ports/task.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface CancelTaskInput {
  readonly actor: Actor;
  readonly taskId: TaskId;
}

export class CancelTaskUseCase implements UseCase<CancelTaskInput, { cancelled: true }> {
  constructor(
    private readonly tasks: TaskRepositoryPort,
    private readonly queue: TaskQueuePort,
    private readonly eventBus: EventBusPort,
  ) {}

  async execute(input: CancelTaskInput): Promise<Result<{ cancelled: true }, AppError>> {
    try {
      const task = await this.tasks.findById(input.taskId);
      if (!task) return err(new NotFoundError('Task', input.taskId));
      if (!TaskPolicy.canCancel(input.actor, task)) {
        return err(new ForbiddenError('Cannot cancel this task'));
      }
      task.cancel();
      await this.tasks.save(task);
      await this.queue.cancelTask(input.taskId);
      await this.eventBus.publish(task.pullEvents());
      return ok({ cancelled: true });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
