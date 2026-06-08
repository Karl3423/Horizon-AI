import type { DomainEvent } from '../shared/domain-event.js';
import type { ChatId, StepId, TaskId, UserId } from '@horizon/shared-utils';
import type { TaskStatus } from './status.js';

export type TaskCreated = DomainEvent<{
  taskId: TaskId;
  userId: UserId;
  chatId: ChatId | null;
  goal: string;
}>;

export type TaskStatusChanged = DomainEvent<{
  taskId: TaskId;
  from: TaskStatus;
  to: TaskStatus;
}>;

export type PlanRevised = DomainEvent<{
  taskId: TaskId;
  revision: number;
  stepCount: number;
}>;

export type StepStarted = DomainEvent<{ taskId: TaskId; stepId: StepId }>;
export type StepCompleted = DomainEvent<{
  taskId: TaskId;
  stepId: StepId;
  ok: boolean;
}>;
export type TaskCompleted = DomainEvent<{ taskId: TaskId }>;
export type TaskFailed = DomainEvent<{ taskId: TaskId; reason: string }>;
