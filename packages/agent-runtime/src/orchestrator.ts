import type { Task } from '@horizon/domain';
import type { LoggerPort } from '@horizon/application';
import type { WorkspacePort } from '@horizon/tool-framework';
import type { PlanExecutor } from './plan-executor.js';
import type { WorkspaceFactory } from './workspace/workspace-port.js';
import type { WorkspaceRegistry } from './workspace/workspace-registry.js';

/**
 * Top-level orchestrator owning the Task lifecycle. The agent worker
 * calls `runTask(taskId)`; the orchestrator loads the task, runs the
 * Planner (or replan), then the PlanExecutor, then Validation.
 */

export interface PlannerAdapter {
  plan(input: { task: Task; errorContext?: string }): Promise<{
    rationale: string;
    steps: Array<{ description: string; toolCall?: { toolId: string; input: Record<string, unknown> } | null }>;
  }>;
}

export type ValidationStatus = 'success' | 'warning' | 'failure';

export interface ValidatorAdapter {
  validate(input: {
    task: Task;
    result: unknown;
    workspace?: WorkspacePort;
  }): Promise<{ status: ValidationStatus; reason?: string }>;
}

export interface OrchestratorDeps {
  readonly loadTask: (id: string) => Promise<Task | null>;
  readonly saveTask: (task: Task) => Promise<void>;
  readonly planner: PlannerAdapter;
  readonly validator: ValidatorAdapter;
  readonly executor: PlanExecutor;
  readonly logger: LoggerPort;
  readonly workspaceFactory: WorkspaceFactory;
  readonly workspaceRegistry: WorkspaceRegistry;
  /**
   * Called once after the workspace is created and BEFORE the planner runs.
   * The worker uses this to copy artifacts from previous tasks (e.g. the
   * prior generated image for image-refinement follow-ups) into the new
   * workspace and to enrich `task.context` with the staged paths.
   */
  readonly prestageWorkspace?: (
    task: Task,
    workspace: WorkspacePort,
  ) => Promise<void>;
  /**
   * Called when a task completes successfully. Receives the workspace so
   * the worker can scan generated files and craft the final reply.
   */
  readonly onTaskCompleted?: (
    task: Task,
    result: unknown,
    workspace: WorkspacePort,
  ) => Promise<void>;
  /**
   * Called when a task fails. Used by the worker to persist a fallback
   * assistant message so the chat UI is never empty after a failure.
   */
  readonly onTaskFailed?: (task: Task, errorMessage: string) => Promise<void>;
}

export class AgentOrchestrator {
  constructor(private readonly deps: OrchestratorDeps) {}

  async runTask(taskId: string, signal?: AbortSignal): Promise<void> {
    const logger = this.deps.logger.child({ taskId });
    const task = await this.deps.loadTask(taskId);
    if (!task) {
      logger.warn('task not found, skipping');
      return;
    }
    if (task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed') {
      logger.info({ status: task.status }, 'task already terminal');
      return;
    }

    let workspace: WorkspacePort | null = null;
    try {
      workspace = await this.deps.workspaceFactory.forTask(task.id);
      this.deps.workspaceRegistry.register(task.id, workspace);
      task.setWorkspaceDir(workspace.rootDir);

      if (this.deps.prestageWorkspace) {
        try {
          await this.deps.prestageWorkspace(task, workspace);
        } catch (err) {
          logger.warn(
            { err: String(err) },
            'prestageWorkspace hook failed; continuing without staged artifacts',
          );
        }
      }

      task.transitionTo('planning');
      await this.deps.saveTask(task);

      const plan = await this.deps.planner.plan({ task });
      task.setPlan(plan);
      await this.deps.saveTask(task);

      task.transitionTo('running');
      await this.deps.saveTask(task);

      const result = await this.deps.executor.execute(task, signal);
      if (!result.ok && result.errorMessage === 'replan-requested') {
        const replan = await this.deps.planner.plan({
          task,
          errorContext:
            result.replanContext ?? 'previous plan was insufficient — please replan',
        });
        task.setPlan(replan);
        await this.deps.saveTask(task);
        const second = await this.deps.executor.execute(task, signal);
        if (!second.ok) {
          await this.failTask(task, second.errorMessage ?? 'unknown');
          return;
        }
        await this.finalize(task, second.result, workspace);
        return;
      }
      if (!result.ok) {
        await this.failTask(task, result.errorMessage ?? 'unknown');
        return;
      }
      await this.finalize(task, result.result, workspace);
    } catch (e) {
      logger.error({ err: String(e) }, 'orchestrator failure');
      await this.failTask(task, e instanceof Error ? e.message : String(e));
    } finally {
      this.deps.workspaceRegistry.unregister(task.id);
    }
  }

  private async finalize(
    task: Task,
    result: unknown,
    workspace: WorkspacePort,
  ): Promise<void> {
    task.transitionTo('validating');
    await this.deps.saveTask(task);

    // Plans that only call `reply.text` are direct chit-chat replies — no
    // factual validation makes sense for them, so we skip the validator call.
    const onlyReply =
      task.plan.steps.length > 0 &&
      task.plan.steps.every((s) => s.props.toolCall?.toolId === 'reply.text');

    let warning: string | null = null;
    if (!onlyReply) {
      const v = await this.deps.validator.validate({ task, result, workspace });
      if (v.status === 'failure') {
        await this.failTask(task, v.reason ?? 'validation failed');
        return;
      }
      if (v.status === 'warning') {
        warning = v.reason ?? 'quality below ideal';
        this.deps.logger.warn(
          { taskId: task.id, reason: warning },
          'task validated with warning — releasing deliverables',
        );
      }
    }
    task.complete(result, { warningMessage: warning });
    await this.deps.saveTask(task);
    if (this.deps.onTaskCompleted) {
      try {
        await this.deps.onTaskCompleted(task, result, workspace);
      } catch (err) {
        this.deps.logger.error(
          { taskId: task.id, err: String(err) },
          'onTaskCompleted hook failed',
        );
      }
    }
  }

  private async failTask(task: Task, errorMessage: string): Promise<void> {
    task.fail(errorMessage);
    await this.deps.saveTask(task);
    if (this.deps.onTaskFailed) {
      try {
        await this.deps.onTaskFailed(task, errorMessage);
      } catch (err) {
        this.deps.logger.error(
          { taskId: task.id, err: String(err) },
          'onTaskFailed hook failed',
        );
      }
    }
  }
}
