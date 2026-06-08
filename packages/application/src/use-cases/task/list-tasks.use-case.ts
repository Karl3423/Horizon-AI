import {
  err,
  ok,
  type AppError,
  type Result,
  toAppError,
  type UserId,
} from '@horizon/shared-utils';
import type { TaskDto } from '@horizon/shared-types';
import { taskToDto } from '../../mappers/task.mapper.js';
import type { TaskRepositoryPort } from '../../ports/task.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface ListTasksInput {
  readonly actor: Actor;
  readonly limit?: number;
  readonly cursor?: string;
}

export class ListTasksUseCase implements UseCase<ListTasksInput, TaskDto[]> {
  constructor(private readonly tasks: TaskRepositoryPort) {}

  async execute(input: ListTasksInput): Promise<Result<TaskDto[], AppError>> {
    try {
      const list = await this.tasks.listForUser(input.actor.userId as UserId, {
        ...(input.limit !== undefined && { limit: input.limit }),
        ...(input.cursor !== undefined && { cursor: input.cursor }),
      });
      return ok(list.map(taskToDto));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
