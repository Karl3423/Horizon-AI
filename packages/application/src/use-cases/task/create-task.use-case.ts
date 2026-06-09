import { Task } from '@horizon/domain';
import type { TaskDto } from '@horizon/shared-types';
import {
  type AppError,
  type ChatId,
  type Result,
  type UserId,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { taskToDto } from '../../mappers/task.mapper.js';
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { TaskQueuePort } from '../../ports/task-queue.port.js';
import type { TaskRepositoryPort } from '../../ports/task.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface CreateTaskInput {
  readonly actor: Actor;
  readonly goal: string;
  readonly chatId?: ChatId;
  readonly context?: Record<string, unknown>;
}

export class CreateTaskUseCase implements UseCase<CreateTaskInput, TaskDto> {
  constructor(
    private readonly tasks: TaskRepositoryPort,
    private readonly queue: TaskQueuePort,
    private readonly eventBus: EventBusPort,
  ) {}

  async execute(input: CreateTaskInput): Promise<Result<TaskDto, AppError>> {
    try {
      const task = Task.create({
        userId: input.actor.userId as UserId,
        chatId: input.chatId ?? null,
        goal: input.goal,
        context: input.context ?? null,
      });
      await this.tasks.save(task);
      await this.eventBus.publish(task.pullEvents());
      await this.queue.enqueueTask({ taskId: task.id });
      return ok(taskToDto(task));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
