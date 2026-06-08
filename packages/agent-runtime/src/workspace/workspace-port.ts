/**
 * Re-export from tool-framework so tools and the runtime see the exact same
 * interface. The implementation lives in `local-workspace.adapter.ts`.
 */
export type { WorkspacePort, WorkspaceFileEntry } from '@horizon/tool-framework';

export interface WorkspaceFactory {
  /** Create (and initialise) a workspace for the given task. */
  forTask(taskId: string): Promise<import('@horizon/tool-framework').WorkspacePort>;
}
