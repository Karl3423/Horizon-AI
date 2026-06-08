import type { Step, Task } from '@horizon/domain';

export type SelfHealAction = 'retry' | 'replan' | 'skip' | 'abort';

export interface SelfHealingPolicy {
  decide(input: {
    task: Task;
    step: Step;
    attempt: number;
    error: string;
  }): SelfHealAction;
}

/**
 * Default policy:
 *  - first failure → retry once
 *  - second failure → replan (Planner gets the error as context)
 *  - third failure → abort
 */
export class DefaultSelfHealingPolicy implements SelfHealingPolicy {
  constructor(
    private readonly maxRetries = 1,
    private readonly maxReplans = 2,
  ) {}

  decide(input: {
    task: Task;
    step: Step;
    attempt: number;
    error: string;
  }): SelfHealAction {
    if (input.attempt <= this.maxRetries) return 'retry';
    if (input.task.plan.revision < this.maxReplans) return 'replan';
    return 'abort';
  }
}
