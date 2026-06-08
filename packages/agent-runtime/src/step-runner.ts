import { newToolExecutionId, type TaskId, type UserId } from '@horizon/shared-utils';
import type { Step } from '@horizon/domain';
import type { Sandbox } from '@horizon/sandbox';
import type { ToolRegistry } from '@horizon/tool-framework';
import type { LoggerPort } from '@horizon/application';
import type { BuildContextInput, ToolContextLogger, ToolFileRegister } from './tool-context.js';
import { buildToolContext } from './tool-context.js';

export interface ToolExecutionLogger {
  log(input: {
    id: string;
    stepId: string;
    toolId: string;
    sandboxId: string | null;
    exitCode: number | null;
    stdout: string | null;
    stderr: string | null;
    durationMs: number;
    completedAt: Date;
  }): Promise<void>;
}

export interface StepRunnerDeps {
  readonly registry: ToolRegistry;
  readonly logger: LoggerPort;
  readonly streamLogger: ToolContextLogger;
  readonly fileRegister: ToolFileRegister;
  readonly toolExecutionLogger: ToolExecutionLogger;
  readonly contextBuilder: (extra: Partial<BuildContextInput>) => BuildContextInput;
}

export interface StepRunResult {
  readonly ok: boolean;
  readonly output?: unknown;
  readonly error?: string;
  readonly durationMs: number;
  /**
   * Patch the tool emitted via `ctx.mergeTaskContext(...)` during execution.
   * The PlanExecutor / orchestrator merges this onto `task.context` after
   * the step. Empty when the tool did not call mergeTaskContext.
   */
  readonly taskContextPatch?: Record<string, unknown>;
}

/**
 * Executes a single Step: validates input, runs the chosen tool,
 * persists ToolExecution audit record.
 */
export class StepRunner {
  constructor(private readonly deps: StepRunnerDeps) {}

  async run(input: {
    taskId: TaskId;
    userId?: UserId;
    chatId?: string | null;
    step: Step;
    sandbox?: Sandbox;
    signal?: AbortSignal;
  }): Promise<StepRunResult> {
    const startedAt = Date.now();
    const tc = input.step.props.toolCall;
    if (!tc) {
      return { ok: false, error: 'Step has no tool call', durationMs: 0 };
    }
    const tool = this.deps.registry.get(tc.toolId);
    if (!tool) {
      return { ok: false, error: `Unknown tool: ${tc.toolId}`, durationMs: 0 };
    }
    const taskContextSink = { patch: {} as Record<string, unknown> };
    const ctx = buildToolContext(
      this.deps.contextBuilder({
        taskId: input.taskId,
        stepId: input.step.id,
        taskContextSink,
        ...(input.userId && { userId: input.userId }),
        ...(input.chatId !== undefined && { chatId: input.chatId }),
        ...(input.sandbox && { sandbox: input.sandbox }),
        ...(input.signal && { signal: input.signal }),
      }),
    );
    try {
      ctx.log('system', `▶ tool ${tool.id} starting…`);
      const out = await tool.execute(ctx, tc.input);
      const durationMs = Date.now() - startedAt;
      ctx.log('system', `✓ tool ${tool.id} ok (${durationMs}ms)`);
      await this.deps.toolExecutionLogger.log({
        id: newToolExecutionId(),
        stepId: input.step.id,
        toolId: tool.id,
        sandboxId: input.sandbox?.id ?? null,
        exitCode: 0,
        stdout: null,
        stderr: null,
        durationMs,
        completedAt: new Date(),
      });
      const ret: StepRunResult = {
        ok: true,
        output: out,
        durationMs,
        ...(Object.keys(taskContextSink.patch).length > 0 && {
          taskContextPatch: taskContextSink.patch,
        }),
      };
      return ret;
    } catch (e) {
      const durationMs = Date.now() - startedAt;
      const message = e instanceof Error ? e.message : String(e);
      ctx.log('system', `✗ tool ${tool.id} failed: ${message}`);
      await this.deps.toolExecutionLogger.log({
        id: newToolExecutionId(),
        stepId: input.step.id,
        toolId: tool.id,
        sandboxId: input.sandbox?.id ?? null,
        exitCode: 1,
        stdout: null,
        stderr: message,
        durationMs,
        completedAt: new Date(),
      });
      return { ok: false, error: message, durationMs };
    }
  }
}
