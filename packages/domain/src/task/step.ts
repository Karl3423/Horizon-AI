import { type StepId, type TaskId, newStepId } from '@horizon/shared-utils';
import type { StepStatus } from './status.js';

export interface ToolCall {
  readonly toolId: string;
  readonly input: Record<string, unknown>;
}

export interface StepProps {
  readonly taskId: TaskId;
  readonly index: number;
  description: string;
  toolCall: ToolCall | null;
  output: unknown;
  status: StepStatus;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
}

export class Step {
  private constructor(
    public readonly id: StepId,
    public props: StepProps,
  ) {}

  static create(input: {
    taskId: TaskId;
    index: number;
    description: string;
    toolCall?: ToolCall | null;
  }): Step {
    return new Step(newStepId(), {
      taskId: input.taskId,
      index: input.index,
      description: input.description,
      toolCall: input.toolCall ?? null,
      output: null,
      status: 'pending',
      errorMessage: null,
      startedAt: null,
      completedAt: null,
    });
  }

  static restore(id: StepId, props: StepProps): Step {
    return new Step(id, props);
  }

  start(): void {
    this.props.status = 'running';
    this.props.startedAt = new Date();
  }

  succeed(output: unknown): void {
    this.props.status = 'succeeded';
    this.props.output = output;
    this.props.completedAt = new Date();
  }

  fail(message: string): void {
    this.props.status = 'failed';
    this.props.errorMessage = message;
    this.props.completedAt = new Date();
  }

  skip(reason?: string): void {
    this.props.status = 'skipped';
    this.props.errorMessage = reason ?? null;
    this.props.completedAt = new Date();
  }
}
