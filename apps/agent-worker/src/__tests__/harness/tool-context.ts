import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalWorkspaceAdapter } from '@horizon/agent-runtime';
import type { TaskId, UserId } from '@horizon/shared-utils';
import type { WorkspacePort } from '@horizon/tool-framework';
import type { ToolContext } from '@horizon/tool-framework';

export interface HarnessContext {
  readonly ctx: ToolContext;
  readonly workspace: WorkspacePort;
  readonly root: string;
  readonly logs: string[];
  readonly outputs: Array<{ name: string; mime: string; sizeBytes: number }>;
  cleanup(): Promise<void>;
}

/**
 * Build a minimal but real {@link ToolContext} backed by a temp-dir
 * {@link LocalWorkspaceAdapter}. Sufficient for pure tools that only touch
 * `ctx.workspace`, `ctx.log` and `ctx.registerOutputFile`. Infra ports the
 * pure tools never call (sandbox/storage/logger) are stubbed and cast.
 */
export async function makeHarnessContext(): Promise<HarnessContext> {
  const root = await fs.mkdtemp(join(tmpdir(), 'horizon-harness-'));
  const workspace = new LocalWorkspaceAdapter({ root });
  await workspace.init();

  const logs: string[] = [];
  const outputs: Array<{ name: string; mime: string; sizeBytes: number }> = [];

  const ctx = {
    taskId: 'tsk_harness' as TaskId,
    userId: 'usr_harness' as UserId,
    stepId: 'step_harness',
    workspace,
    logger: {
      debug() {},
      info() {},
      warn() {},
      error() {},
    },
    storage: {},
    sandboxProvider: {},
    log(_stream: 'stdout' | 'stderr' | 'system', chunk: string) {
      logs.push(chunk);
    },
    async registerOutputFile(input: { name: string; mime: string; body: Buffer }) {
      outputs.push({ name: input.name, mime: input.mime, sizeBytes: input.body.byteLength });
      return {
        fileId: `file_${outputs.length}`,
        sha256: 'x'.repeat(64),
        sizeBytes: input.body.byteLength,
      };
    },
  } as unknown as ToolContext;

  return {
    ctx,
    workspace,
    root,
    logs,
    outputs,
    async cleanup() {
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}
