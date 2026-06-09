import type { LoggerPort } from '@horizon/application';
import type { Task } from '@horizon/domain';
import type { LivePreviewRegistry, Sandbox, SandboxProvider } from '@horizon/sandbox';
import { type ProfileName, getProfile } from '@horizon/sandbox';
import type { SandboxId } from '@horizon/shared-utils';
import type { ToolRegistry } from '@horizon/tool-framework';
import type { SelfHealingPolicy } from './self-healing.js';
import type { StepRunner } from './step-runner.js';

export interface PlanExecutorDeps {
  readonly registry: ToolRegistry;
  readonly sandboxProvider: SandboxProvider;
  readonly stepRunner: StepRunner;
  readonly selfHeal: SelfHealingPolicy;
  readonly logger: LoggerPort;
  readonly onReplanRequested?: (task: Task, errorContext: string) => Promise<void>;
  /**
   * Optional registry that knows which sandboxes have ownership
   * transferred to a long-lived LivePreview. The executor consults it
   * in `finally` to SKIP destroy for those sandboxes — the worker's
   * idle reaper destroys them at TTL expiry instead.
   */
  readonly livePreviewRegistry?: LivePreviewRegistry;
}

export interface PlanExecutionResult {
  readonly ok: boolean;
  readonly result?: unknown;
  readonly errorMessage?: string;
  /** When errorMessage === 'replan-requested', contains the triggering error text. */
  readonly replanContext?: string;
}

/**
 * Iterates over a Task's Plan, runs each Step (managing a Sandbox where
 * needed), and dispatches to the SelfHealingPolicy on failure.
 */
export class PlanExecutor {
  constructor(private readonly deps: PlanExecutorDeps) {}

  async execute(task: Task, signal?: AbortSignal): Promise<PlanExecutionResult> {
    const sandboxes = new Map<string, Sandbox>(); // profile → sandbox (reused per plan)
    try {
      let safetyCounter = 0;
      while (true) {
        if (signal?.aborted) {
          return { ok: false, errorMessage: 'Cancelled' };
        }
        const step = task.plan.nextPending();
        if (!step) break;
        safetyCounter++;
        if (safetyCounter > 100) {
          return { ok: false, errorMessage: 'Plan execution exceeded safety budget' };
        }

        const tool = step.props.toolCall
          ? this.deps.registry.get(step.props.toolCall.toolId)
          : null;
        let sandbox: Sandbox | undefined;
        if (tool?.requiresSandbox) {
          const profileName = (tool.sandboxProfile ?? 'code-execution') as ProfileName;
          sandbox = sandboxes.get(profileName);
          if (!sandbox) {
            const baseSpec = getProfile(profileName);
            const spec = task.workspaceDir
              ? { ...baseSpec, taskWorkspaceDir: task.workspaceDir }
              : baseSpec;
            sandbox = await this.deps.sandboxProvider.createSandbox(spec);
            sandboxes.set(profileName, sandbox);
          }
        }

        task.recordStepStarted(step);

        let attempt = 0;
        // attempt loop for self-healing
        // first attempt is 1
        let runOk = false;
        let lastErr = '';
        let lastOut: unknown = null;
        while (true) {
          attempt += 1;
          const r = await this.deps.stepRunner.run({
            taskId: task.id,
            userId: task.userId,
            chatId: task.chatId,
            step,
            ...(sandbox && { sandbox }),
            ...(signal && { signal }),
          });
          if (r.ok) {
            runOk = true;
            lastOut = r.output;
            if (r.taskContextPatch) {
              task.mergeContext(r.taskContextPatch);
            }
            break;
          }
          lastErr = r.error ?? 'Unknown error';
          const action = this.deps.selfHeal.decide({
            task,
            step,
            attempt,
            error: lastErr,
          });
          if (action === 'retry') continue;
          if (action === 'skip') break;
          if (action === 'replan') {
            await this.deps.onReplanRequested?.(task, lastErr);
            task.recordStepResult(step, false, `replan-triggered: ${lastErr}`);
            return { ok: false, errorMessage: 'replan-requested', replanContext: lastErr };
          }
          break; // abort
        }
        if (runOk) task.recordStepResult(step, true, lastOut);
        else task.recordStepResult(step, false, lastErr);
      }

      if (task.plan.hasFailures()) {
        return { ok: false, errorMessage: 'One or more steps failed' };
      }
      // The Plan's last successful step output is treated as the Task's result.
      const last = task.plan.steps.at(-1);
      return { ok: true, result: last?.props.output ?? null };
    } finally {
      const registry = this.deps.livePreviewRegistry;
      await Promise.all(
        Array.from(sandboxes.values()).map((s) => {
          if (registry?.isSandboxAttached(s.id as SandboxId)) {
            // Ownership transferred to the LivePreview — the worker's
            // idle reaper destroys this sandbox at TTL expiry.
            return Promise.resolve();
          }
          return s.destroy().catch(() => {});
        }),
      );
    }
  }
}
