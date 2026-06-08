import type { TaskId } from '@horizon/shared-utils';
import { Step, type ToolCall } from './step.js';

export interface PlanProps {
  rationale: string;
  steps: Step[];
  revision: number;
}

/**
 * A Plan is a sequence of Steps. Plans are mutable inside a Task aggregate
 * (the Task is the consistency boundary) — replanning yields a new plan
 * with an incremented revision.
 */
export class Plan {
  private constructor(public props: PlanProps) {}

  static empty(): Plan {
    return new Plan({ rationale: '', steps: [], revision: 0 });
  }

  static fromSteps(input: {
    taskId: TaskId;
    rationale: string;
    steps: Array<{ description: string; toolCall?: ToolCall | null }>;
  }): Plan {
    const steps = input.steps.map((s, i) =>
      Step.create({
        taskId: input.taskId,
        index: i,
        description: s.description,
        toolCall: s.toolCall ?? null,
      }),
    );
    return new Plan({ rationale: input.rationale, steps, revision: 0 });
  }

  static restore(props: PlanProps): Plan {
    return new Plan(props);
  }

  get steps(): Step[] {
    return this.props.steps;
  }
  get revision(): number {
    return this.props.revision;
  }
  get rationale(): string {
    return this.props.rationale;
  }

  nextPending(): Step | undefined {
    return this.props.steps.find((s) => s.props.status === 'pending');
  }

  allCompleted(): boolean {
    return this.props.steps.every(
      (s) => s.props.status === 'succeeded' || s.props.status === 'skipped',
    );
  }

  hasFailures(): boolean {
    return this.props.steps.some((s) => s.props.status === 'failed');
  }

  /** Replace the plan with new steps; bumps revision. */
  replace(input: {
    rationale: string;
    steps: Array<{ description: string; toolCall?: ToolCall | null }>;
    taskId: TaskId;
  }): void {
    this.props.rationale = input.rationale;
    this.props.steps = input.steps.map((s, i) =>
      Step.create({
        taskId: input.taskId,
        index: i,
        description: s.description,
        toolCall: s.toolCall ?? null,
      }),
    );
    this.props.revision += 1;
  }
}
