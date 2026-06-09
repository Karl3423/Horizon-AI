import type { FileStoragePort, LoggerPort } from '@horizon/application';
import type { Sandbox, SandboxProvider } from '@horizon/sandbox';
import type { ToolCategory } from '@horizon/shared-types';
import type { TaskId, UserId } from '@horizon/shared-utils';
import type { z } from 'zod';
import type { Permission } from './permissions.js';
import type { WorkspacePort } from './workspace.js';

export interface ToolContext {
  readonly taskId: TaskId;
  readonly userId: UserId;
  readonly stepId: string;
  readonly logger: LoggerPort;
  readonly storage: FileStoragePort;
  readonly sandboxProvider: SandboxProvider;
  readonly signal?: AbortSignal;
  /** Sandbox handed to tools that declared requiresSandbox: true. */
  readonly sandbox?: Sandbox;
  /** Per-task workspace (filesystem-backed today, sandboxable later). */
  readonly workspace: WorkspacePort;
  /** Append a log chunk that will be streamed to the user. */
  log(stream: 'stdout' | 'stderr' | 'system', chunk: string): void;
  /** Register a generated file with the task so the API can return it. */
  registerOutputFile(input: {
    name: string;
    mime: string;
    body: Buffer;
  }): Promise<{ fileId: string; sha256: string; sizeBytes: number }>;
  /**
   * Shallow-merge a patch into `task.context`. The orchestrator drains
   * the patch after the step runs and persists it onto the Task. Used
   * for cross-step metadata (e.g. `codeProject` shape across scaffold
   * and run steps).
   */
  mergeTaskContext?(patch: Record<string, unknown>): void;
  /**
   * Start a long-lived preview attached to the current step's sandbox.
   * The PlanExecutor MUST NOT destroy the sandbox afterwards — the
   * worker's reaper handles teardown at idle TTL. Returns the public
   * `/api/v1/previews/:id` URL the frontend can iframe.
   */
  startLivePreview?(input: {
    port: number;
    entrypoint: string;
    ttlMs?: number;
  }): Promise<{ previewId: string; url: string }>;
}

export interface Tool<TInput = unknown, TOutput = unknown> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ToolCategory;
  readonly inputSchema: z.ZodSchema<TInput>;
  readonly outputSchema: z.ZodSchema<TOutput>;
  readonly requiresSandbox: boolean;
  readonly sandboxProfile?: string;
  readonly permissions: readonly Permission[];
  /** Estimated cost weight used by selector / scheduler. 1 = cheap. */
  readonly weight?: number;
  execute(ctx: ToolContext, input: TInput): Promise<TOutput>;
}
