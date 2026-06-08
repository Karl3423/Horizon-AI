import type { WorkspacePort } from '@horizon/tool-framework';

/**
 * Process-local registry of active per-task workspaces. The orchestrator
 * registers a workspace before planning starts and removes it after the
 * task terminates. The Worker's `contextBuilder` looks the workspace up
 * here when building per-step ToolContexts.
 */
export class WorkspaceRegistry {
  private readonly map = new Map<string, WorkspacePort>();

  register(taskId: string, ws: WorkspacePort): void {
    this.map.set(taskId, ws);
  }

  get(taskId: string): WorkspacePort | undefined {
    return this.map.get(taskId);
  }

  require(taskId: string): WorkspacePort {
    const ws = this.map.get(taskId);
    if (!ws) {
      throw new Error(
        `No workspace registered for task ${taskId}. Did the orchestrator initialise it?`,
      );
    }
    return ws;
  }

  unregister(taskId: string): void {
    this.map.delete(taskId);
  }
}
