import type { Task, Step } from '@horizon/domain';
import type { PlanDto, StepDto, TaskDto } from '@horizon/shared-types';

export function stepToDto(step: Step): StepDto {
  return {
    id: step.id,
    taskId: step.props.taskId,
    index: step.props.index,
    description: step.props.description,
    toolId: step.props.toolCall?.toolId ?? null,
    input: step.props.toolCall?.input ?? null,
    output: step.props.output as StepDto['output'],
    status: step.props.status,
    errorMessage: step.props.errorMessage,
    startedAt: step.props.startedAt?.toISOString() ?? null,
    completedAt: step.props.completedAt?.toISOString() ?? null,
  };
}

export function taskToDto(task: Task): TaskDto {
  const plan: PlanDto | null =
    task.plan.steps.length > 0
      ? {
          rationale: task.plan.rationale,
          steps: task.plan.steps.map(stepToDto),
          revision: task.plan.revision,
        }
      : null;
  return {
    id: task.id,
    userId: task.userId,
    chatId: task.chatId,
    goal: task.goal,
    mode: task.mode,
    workspaceDir: task.workspaceDir,
    deliverables: task.deliverables.map((d) => ({
      type: d.type,
      relPath: d.relPath,
      ...(d.fileId !== undefined && { fileId: d.fileId }),
      ...(d.sizeBytes !== undefined && { sizeBytes: d.sizeBytes }),
    })),
    status: task.status,
    plan,
    result: task.result as TaskDto['result'],
    errorMessage: task.errorMessage,
    warningMessage: task.warningMessage,
    context: (task.context as Record<string, unknown> | null) ?? null,
    createdAt: task.createdAt.toISOString(),
    startedAt: task.startedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}
