import type { TaskRepositoryPort } from '@horizon/application';
import { type Deliverable, Plan, Step, Task, type TaskMode } from '@horizon/domain';
import type { ChatId, StepId, TaskId, UserId } from '@horizon/shared-utils';
import { Prisma, type PrismaClient } from '../client.js';

type TaskStatus =
  | 'pending'
  | 'planning'
  | 'running'
  | 'validating'
  | 'completed'
  | 'failed'
  | 'cancelled';
type StepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped';

interface TaskRow {
  id: string;
  userId: string;
  chatId: string | null;
  goal: string;
  mode: string;
  workspaceDir: string | null;
  deliverables: Prisma.JsonValue;
  status: string;
  planJson: Prisma.JsonValue | null;
  context: Prisma.JsonValue | null;
  modelHint: string | null;
  result: Prisma.JsonValue | null;
  errorMessage: string | null;
  warningMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
  steps: StepRow[];
}

interface StepRow {
  id: string;
  taskId: string;
  index: number;
  description: string;
  toolId: string | null;
  input: Prisma.JsonValue | null;
  output: Prisma.JsonValue | null;
  status: string;
  errorMessage: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
}

export class TaskPortAdapter implements TaskRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: TaskId): Promise<Task | null> {
    const row = await this.prisma.task.findUnique({
      where: { id },
      include: { steps: { orderBy: { index: 'asc' } } },
    });
    return row ? toTask(row as unknown as TaskRow) : null;
  }

  async listForUser(
    userId: UserId,
    opts: { limit?: number; cursor?: string } = {},
  ): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: opts.limit ?? 20,
      include: { steps: { orderBy: { index: 'asc' } } },
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
    return rows.map((r) => toTask(r as unknown as TaskRow));
  }

  async save(task: Task): Promise<void> {
    const planJson: Prisma.InputJsonValue = serializePlan(task.plan);
    const data = {
      userId: task.userId,
      chatId: task.chatId,
      goal: task.goal,
      mode: task.mode,
      workspaceDir: task.workspaceDir,
      deliverables: (task.deliverables ?? []) as unknown as Prisma.InputJsonValue,
      status: task.status as TaskStatus,
      planJson,
      context: task.context ? (task.context as Prisma.InputJsonValue) : Prisma.DbNull,
      modelHint: task.modelHint,
      result: task.result ? (task.result as Prisma.InputJsonValue) : Prisma.DbNull,
      errorMessage: task.errorMessage,
      warningMessage: task.warningMessage,
      startedAt: task.startedAt,
      completedAt: task.completedAt,
    };
    await this.prisma.task.upsert({
      where: { id: task.id },
      create: { id: task.id, ...data, createdAt: task.createdAt },
      update: data,
    });
    await this.persistSteps(task);
  }

  private async persistSteps(task: Task): Promise<void> {
    for (const step of task.plan.steps) {
      const data = {
        index: step.props.index,
        description: step.props.description,
        toolId: step.props.toolCall?.toolId ?? null,
        input: step.props.toolCall?.input
          ? (step.props.toolCall.input as Prisma.InputJsonValue)
          : Prisma.DbNull,
        output: step.props.output ? (step.props.output as Prisma.InputJsonValue) : Prisma.DbNull,
        status: step.props.status as StepStatus,
        errorMessage: step.props.errorMessage,
        startedAt: step.props.startedAt,
        completedAt: step.props.completedAt,
      };
      await this.prisma.taskStep.upsert({
        where: { taskId_index: { taskId: task.id, index: step.props.index } },
        create: { id: step.id, taskId: task.id, ...data },
        update: data,
      });
    }
  }
}

function toTask(row: TaskRow): Task {
  const stepDomain = row.steps.map((s) =>
    Step.restore(s.id as StepId, {
      taskId: row.id as TaskId,
      index: s.index,
      description: s.description,
      toolCall: s.toolId
        ? { toolId: s.toolId, input: (s.input ?? {}) as Record<string, unknown> }
        : null,
      output: s.output,
      status: s.status as StepStatus,
      errorMessage: s.errorMessage,
      startedAt: s.startedAt,
      completedAt: s.completedAt,
    }),
  );
  const planObj = (row.planJson ?? { rationale: '', revision: 0 }) as {
    rationale?: string;
    revision?: number;
  };
  return Task.restore(row.id as TaskId, {
    userId: row.userId as UserId,
    chatId: row.chatId as ChatId | null,
    goal: row.goal,
    mode: ((row.mode as TaskMode) ?? 'task') as TaskMode,
    workspaceDir: row.workspaceDir,
    deliverables: Array.isArray(row.deliverables)
      ? (row.deliverables as unknown as Deliverable[])
      : [],
    status: row.status as TaskStatus,
    plan: Plan.restore({
      rationale: planObj.rationale ?? '',
      revision: planObj.revision ?? 0,
      steps: stepDomain,
    }),
    result: row.result,
    errorMessage: row.errorMessage,
    warningMessage: row.warningMessage ?? null,
    modelHint: row.modelHint,
    context: row.context as Record<string, unknown> | null,
    createdAt: row.createdAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  });
}

function serializePlan(plan: Plan): Prisma.InputJsonValue {
  return { rationale: plan.rationale, revision: plan.revision } as Prisma.InputJsonValue;
}
