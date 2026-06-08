import {
  err,
  ForbiddenError,
  NotFoundError,
  ok,
  type AppError,
  type Result,
  type TaskId,
  toAppError,
} from '@horizon/shared-utils';
import type { TaskDto } from '@horizon/shared-types';
import { taskToDto } from '../../mappers/task.mapper.js';
import type { TaskRepositoryPort } from '../../ports/task.port.js';
import { TaskPolicy } from '../../policies/task.policy.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface GetTaskInput {
  readonly actor: Actor;
  readonly taskId: TaskId;
}

export class GetTaskUseCase implements UseCase<GetTaskInput, TaskDto> {
  constructor(private readonly tasks: TaskRepositoryPort) {}

  async execute(input: GetTaskInput): Promise<Result<TaskDto, AppError>> {
    try {
      const task = await this.tasks.findById(input.taskId);
      if (!task) return err(new NotFoundError('Task', input.taskId));
      if (!TaskPolicy.canRead(input.actor, task)) {
        return err(new ForbiddenError('Cannot read this task'));
      }
      return ok(taskToDto(task));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
