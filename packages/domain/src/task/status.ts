export type TaskStatus =
  | 'pending'
  | 'planning'
  | 'running'
  | 'validating'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type StepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';

const TASK_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  pending: ['planning', 'cancelled', 'failed'],
  planning: ['running', 'failed', 'cancelled'],
  running: ['validating', 'failed', 'cancelled', 'planning'],
  validating: ['completed', 'failed', 'running'],
  completed: [],
  failed: [],
  cancelled: [],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TASK_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTerminal(status: TaskStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}
