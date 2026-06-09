import { type ChatId, type TaskId, type UserId, newNanoId, newTaskId } from '@horizon/shared-utils';
import { DomainError } from '../errors.js';
import { AggregateRoot } from '../shared/aggregate-root.js';
import { createDomainEvent } from '../shared/domain-event.js';
import { Plan } from './plan.js';
import { type TaskStatus, canTransition, isTerminal } from './status.js';
import type { Step, ToolCall } from './step.js';

export type TaskMode = 'chat' | 'task';

export interface Deliverable {
  readonly type: string;
  readonly relPath: string;
  readonly fileId?: string;
  readonly sizeBytes?: number;
}

export interface TaskProps {
  readonly userId: UserId;
  readonly chatId: ChatId | null;
  readonly goal: string;
  mode: TaskMode;
  workspaceDir: string | null;
  deliverables: ReadonlyArray<Deliverable>;
  status: TaskStatus;
  plan: Plan;
  result: unknown;
  errorMessage: string | null;
  warningMessage: string | null;
  modelHint: string | null;
  context: Record<string, unknown> | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
}

export class Task extends AggregateRoot<TaskId> {
  private constructor(
    id: TaskId,
    private props: TaskProps,
  ) {
    super(id);
  }

  static create(input: {
    userId: UserId;
    chatId?: ChatId | null;
    goal: string;
    mode?: TaskMode;
    modelHint?: string | null;
    context?: Record<string, unknown> | null;
  }): Task {
    const goal = input.goal.trim();
    if (goal.length === 0) throw new DomainError('Task goal cannot be empty');
    if (goal.length > 10_000) throw new DomainError('Task goal is too long');

    const id = newTaskId();
    const task = new Task(id, {
      userId: input.userId,
      chatId: input.chatId ?? null,
      goal,
      mode: input.mode ?? 'task',
      workspaceDir: null,
      deliverables: [],
      status: 'pending',
      plan: Plan.empty(),
      result: null,
      errorMessage: null,
      warningMessage: null,
      modelHint: input.modelHint ?? null,
      context: input.context ?? null,
      createdAt: new Date(),
      startedAt: null,
      completedAt: null,
    });
    task.addEvent(
      createDomainEvent(
        'task.created',
        id,
        {
          taskId: id,
          userId: input.userId,
          chatId: input.chatId ?? null,
          goal,
        },
        newNanoId(),
      ),
    );
    return task;
  }

  static restore(id: TaskId, props: TaskProps): Task {
    return new Task(id, props);
  }

  get status(): TaskStatus {
    return this.props.status;
  }
  get plan(): Plan {
    return this.props.plan;
  }
  get userId(): UserId {
    return this.props.userId;
  }
  get chatId(): ChatId | null {
    return this.props.chatId;
  }
  get goal(): string {
    return this.props.goal;
  }
  get result(): unknown {
    return this.props.result;
  }
  get errorMessage(): string | null {
    return this.props.errorMessage;
  }
  get warningMessage(): string | null {
    return this.props.warningMessage;
  }
  get modelHint(): string | null {
    return this.props.modelHint;
  }
  get context(): Record<string, unknown> | null {
    return this.props.context;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get startedAt(): Date | null {
    return this.props.startedAt;
  }
  get completedAt(): Date | null {
    return this.props.completedAt;
  }
  get mode(): TaskMode {
    return this.props.mode;
  }
  get workspaceDir(): string | null {
    return this.props.workspaceDir;
  }
  get deliverables(): ReadonlyArray<Deliverable> {
    return this.props.deliverables;
  }

  setWorkspaceDir(dir: string): void {
    this.props.workspaceDir = dir;
  }

  /**
   * Shallow-merge new keys into `task.context`. Used by the orchestrator's
   * prestage hook to record paths of artifacts copied into the workspace
   * (e.g. `imageRefinement.priorImagePath` after staging a prior image).
   */
  mergeContext(patch: Record<string, unknown>): void {
    const current = this.props.context ?? {};
    this.props.context = { ...current, ...patch };
  }

  addDeliverable(d: Deliverable): void {
    this.props.deliverables = [...this.props.deliverables, d];
  }

  setDeliverables(ds: ReadonlyArray<Deliverable>): void {
    this.props.deliverables = [...ds];
  }

  transitionTo(next: TaskStatus): void {
    if (this.props.status === next) return;
    if (!canTransition(this.props.status, next)) {
      throw new DomainError(`Illegal status transition: ${this.props.status} → ${next}`);
    }
    const prev = this.props.status;
    this.props.status = next;
    if (next === 'running' && !this.props.startedAt) this.props.startedAt = new Date();
    if (isTerminal(next)) this.props.completedAt = new Date();
    this.addEvent(
      createDomainEvent(
        'task.status_changed',
        this.id,
        { taskId: this.id, from: prev, to: next },
        newNanoId(),
      ),
    );
  }

  setPlan(input: {
    rationale: string;
    steps: Array<{ description: string; toolCall?: ToolCall | null }>;
  }): void {
    this.props.plan.replace({ ...input, taskId: this.id });
    this.addEvent(
      createDomainEvent(
        'task.plan_revised',
        this.id,
        {
          taskId: this.id,
          revision: this.props.plan.revision,
          stepCount: this.props.plan.steps.length,
        },
        newNanoId(),
      ),
    );
  }

  recordStepStarted(step: Step): void {
    step.start();
    this.addEvent(
      createDomainEvent(
        'task.step_started',
        this.id,
        { taskId: this.id, stepId: step.id },
        newNanoId(),
      ),
    );
  }

  recordStepResult(step: Step, ok: boolean, outputOrMessage: unknown): void {
    if (ok) step.succeed(outputOrMessage);
    else step.fail(String(outputOrMessage));
    this.addEvent(
      createDomainEvent(
        'task.step_completed',
        this.id,
        { taskId: this.id, stepId: step.id, ok },
        newNanoId(),
      ),
    );
  }

  complete(result: unknown, opts?: { warningMessage?: string | null }): void {
    this.props.result = result;
    if (opts && opts.warningMessage !== undefined) {
      this.props.warningMessage = opts.warningMessage;
    }
    // Completion always passes through `validating` (the Validation Agent
    // gate). Callers that complete straight from `running` are routed
    // through it automatically.
    if (this.props.status === 'running') {
      this.transitionTo('validating');
    }
    this.transitionTo('completed');
    this.addEvent(createDomainEvent('task.completed', this.id, { taskId: this.id }, newNanoId()));
  }

  setWarning(warning: string | null): void {
    this.props.warningMessage = warning;
  }

  fail(reason: string): void {
    this.props.errorMessage = reason;
    this.transitionTo('failed');
    this.addEvent(
      createDomainEvent('task.failed', this.id, { taskId: this.id, reason }, newNanoId()),
    );
  }

  cancel(): void {
    if (isTerminal(this.props.status)) return;
    this.transitionTo('cancelled');
  }
}
