import { createHash } from 'node:crypto';
import type { FileStoragePort, LoggerPort } from '@horizon/application';
import type { Sandbox, SandboxProvider } from '@horizon/sandbox';
import type { TaskId, UserId } from '@horizon/shared-utils';
import { newFileId } from '@horizon/shared-utils';
import type { ToolContext, WorkspacePort } from '@horizon/tool-framework';

export interface ToolContextLogger {
  append(input: {
    stepId: string | null;
    stream: 'stdout' | 'stderr' | 'system';
    chunk: string;
    at: string;
  }): Promise<void>;
}

export interface ToolFileRegister {
  attachToTask(taskId: TaskId, fileId: string, kind?: string): Promise<void>;
  createFileRecord(input: {
    id: string;
    ownerId: UserId;
    name: string;
    mime: string;
    sizeBytes: number;
    sha256: string;
    storageKey: string;
  }): Promise<void>;
}

export interface LivePreviewStarter {
  start(input: {
    sandbox: Sandbox;
    taskId: TaskId;
    userId: UserId;
    chatId: string | null;
    port: number;
    entrypoint: string;
    ttlMs?: number;
  }): Promise<{ previewId: string; url: string }>;
}

export interface BuildContextInput {
  readonly taskId: TaskId;
  readonly userId: UserId;
  readonly chatId?: string | null;
  readonly stepId: string;
  readonly logger: LoggerPort;
  readonly streamLogger: ToolContextLogger;
  readonly storage: FileStoragePort;
  readonly sandboxProvider: SandboxProvider;
  readonly workspace: WorkspacePort;
  readonly sandbox?: Sandbox;
  readonly signal?: AbortSignal;
  readonly fileRegister: ToolFileRegister;
  /**
   * Optional sink for `ctx.mergeTaskContext(patch)` calls. The orchestrator
   * passes a fresh sink per step and drains it after the tool resolves so
   * the patch can be persisted onto the Task aggregate.
   */
  readonly taskContextSink?: { patch: Record<string, unknown> };
  /** Optional injector for `ctx.startLivePreview` (set by the worker). */
  readonly livePreviewStarter?: LivePreviewStarter;
}

export function buildToolContext(args: BuildContextInput): ToolContext {
  return {
    taskId: args.taskId,
    userId: args.userId,
    stepId: args.stepId,
    logger: args.logger,
    storage: args.storage,
    sandboxProvider: args.sandboxProvider,
    workspace: args.workspace,
    ...(args.sandbox && { sandbox: args.sandbox }),
    ...(args.signal && { signal: args.signal }),
    log(stream, chunk) {
      void args.streamLogger.append({
        stepId: args.stepId,
        stream,
        chunk,
        at: new Date().toISOString(),
      });
    },
    async registerOutputFile(input) {
      const fileId = newFileId();
      const sha = createHash('sha256').update(input.body).digest('hex');
      const key = `tasks/${args.taskId}/outputs/${fileId}/${encodeURIComponent(input.name)}`;
      const put = await args.storage.putObject({
        key,
        body: input.body,
        mime: input.mime,
        metadata: { taskId: args.taskId, owner: args.userId },
      });
      await args.fileRegister.createFileRecord({
        id: fileId,
        ownerId: args.userId,
        name: input.name,
        mime: input.mime,
        sizeBytes: put.sizeBytes,
        sha256: sha,
        storageKey: key,
      });
      await args.fileRegister.attachToTask(args.taskId, fileId, 'output');
      return { fileId, sha256: sha, sizeBytes: put.sizeBytes };
    },
    mergeTaskContext(patch) {
      if (!args.taskContextSink) return;
      args.taskContextSink.patch = mergeTaskContextPatch(args.taskContextSink.patch, patch);
    },
    ...(args.livePreviewStarter && args.sandbox
      ? {
          async startLivePreview(input) {
            if (!args.sandbox) {
              throw new Error('startLivePreview requires a sandbox');
            }
            return args.livePreviewStarter!.start({
              sandbox: args.sandbox,
              taskId: args.taskId,
              userId: args.userId,
              chatId: args.chatId ?? null,
              port: input.port,
              entrypoint: input.entrypoint,
              ...(input.ttlMs !== undefined && { ttlMs: input.ttlMs }),
            });
          },
        }
      : {}),
  };
}

/**
 * Two-level shallow merge: top-level keys are merged, and if both sides
 * supply an object for the same top-level key, those object values are
 * shallow-merged too. This lets a tool emit only the new keys of an
 * `imageRefinement` / `codeProject` sub-object without clobbering keys
 * a previous step already set.
 */
function mergeTaskContextPatch(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...left };
  for (const [k, v] of Object.entries(right)) {
    const prior = out[k];
    if (
      prior &&
      typeof prior === 'object' &&
      !Array.isArray(prior) &&
      v &&
      typeof v === 'object' &&
      !Array.isArray(v)
    ) {
      out[k] = { ...(prior as Record<string, unknown>), ...(v as Record<string, unknown>) };
    } else {
      out[k] = v;
    }
  }
  return out;
}
