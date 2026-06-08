import type { Task } from '@horizon/domain';
import type { Actor } from '../use-case.js';

export const TaskPolicy = {
  canRead(actor: Actor, task: Task): boolean {
    return actor.role === 'admin' || actor.role === 'system' || actor.userId === task.userId;
  },
  canCancel(actor: Actor, task: Task): boolean {
    return this.canRead(actor, task);
  },
};
