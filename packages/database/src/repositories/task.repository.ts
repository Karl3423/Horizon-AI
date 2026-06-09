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

export class TaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: {
    id: string;
    userId: string;
    chatId?: string | null;
    goal: string;
    modelHint?: string | null;
    context?: Prisma.JsonValue | null;
  }) {
    return this.prisma.task.create({
      data: {
        id: data.id,
        userId: data.userId,
        chatId: data.chatId ?? null,
        goal: data.goal,
        modelHint: data.modelHint ?? null,
        context: data.context as Prisma.InputJsonValue | undefined,
        status: 'pending',
      },
    });
  }

  findById(id: string) {
    return this.prisma.task.findUnique({
      where: { id },
      include: { steps: { orderBy: { index: 'asc' } } },
    });
  }

  updateStatus(
    id: string,
    status: TaskStatus,
    extra: {
      startedAt?: Date;
      completedAt?: Date;
      errorMessage?: string | null;
      result?: Prisma.JsonValue | null;
    } = {},
  ) {
    return this.prisma.task.update({
      where: { id },
      data: {
        status,
        ...(extra.startedAt !== undefined && { startedAt: extra.startedAt }),
        ...(extra.completedAt !== undefined && { completedAt: extra.completedAt }),
        ...(extra.errorMessage !== undefined && { errorMessage: extra.errorMessage }),
        ...(extra.result !== undefined && {
          result: extra.result as Prisma.InputJsonValue,
        }),
      },
    });
  }

  savePlan(id: string, planJson: Prisma.JsonValue) {
    return this.prisma.task.update({
      where: { id },
      data: { planJson: planJson as Prisma.InputJsonValue },
    });
  }

  listForUser(userId: string, opts: { limit?: number; cursor?: string } = {}) {
    return this.prisma.task.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: opts.limit ?? 20,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
  }
}

export class TaskStepRepository {
  constructor(private readonly prisma: PrismaClient) {}

  createMany(
    taskId: string,
    steps: Array<{
      id: string;
      index: number;
      description: string;
      toolId?: string | null;
      input?: Prisma.JsonValue | null;
    }>,
  ) {
    return this.prisma.taskStep.createMany({
      data: steps.map((s) => ({
        id: s.id,
        taskId,
        index: s.index,
        description: s.description,
        toolId: s.toolId ?? null,
        input: s.input as Prisma.InputJsonValue | undefined,
      })),
    });
  }

  updateStatus(
    id: string,
    status: StepStatus,
    extra: {
      startedAt?: Date;
      completedAt?: Date;
      output?: Prisma.JsonValue | null;
      errorMessage?: string | null;
    } = {},
  ) {
    return this.prisma.taskStep.update({
      where: { id },
      data: {
        status,
        ...(extra.startedAt !== undefined && { startedAt: extra.startedAt }),
        ...(extra.completedAt !== undefined && { completedAt: extra.completedAt }),
        ...(extra.output !== undefined && {
          output: extra.output as Prisma.InputJsonValue,
        }),
        ...(extra.errorMessage !== undefined && { errorMessage: extra.errorMessage }),
      },
    });
  }

  listForTask(taskId: string) {
    return this.prisma.taskStep.findMany({
      where: { taskId },
      orderBy: { index: 'asc' },
    });
  }
}

export class AgentExecutionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  log(data: {
    id: string;
    taskId: string;
    agentType: string;
    input: Prisma.JsonValue;
    output?: Prisma.JsonValue | null;
    durationMs?: number;
    tokensUsed?: number;
    costUsd?: number;
    errorMessage?: string | null;
  }) {
    return this.prisma.agentExecution.create({
      data: {
        id: data.id,
        taskId: data.taskId,
        agentType: data.agentType,
        input: data.input as Prisma.InputJsonValue,
        output: data.output ? (data.output as Prisma.InputJsonValue) : Prisma.DbNull,
        durationMs: data.durationMs ?? null,
        tokensUsed: data.tokensUsed ?? null,
        costUsd: data.costUsd ?? null,
        errorMessage: data.errorMessage ?? null,
      },
    });
  }
}

export class ToolExecutionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  log(data: {
    id: string;
    stepId: string;
    toolId: string;
    sandboxId?: string | null;
    exitCode?: number | null;
    stdout?: string | null;
    stderr?: string | null;
    durationMs?: number;
    completedAt?: Date;
  }) {
    return this.prisma.toolExecution.create({
      data: {
        id: data.id,
        stepId: data.stepId,
        toolId: data.toolId,
        sandboxId: data.sandboxId ?? null,
        exitCode: data.exitCode ?? null,
        stdout: data.stdout ?? null,
        stderr: data.stderr ?? null,
        durationMs: data.durationMs ?? null,
        completedAt: data.completedAt ?? null,
      },
    });
  }
}
