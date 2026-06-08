/**
 * Per-task workspace abstraction exposed to tools via `ToolContext.workspace`.
 * Implementations live in `@horizon/agent-runtime` (currently filesystem-backed)
 * so tools depend only on the interface, not the storage layer.
 */
export interface WorkspaceFileEntry {
  readonly path: string;
  readonly sizeBytes: number;
  readonly isDir: boolean;
}

export interface WorkspacePort {
  readonly rootDir: string;
  init(): Promise<void>;
  writeFile(relPath: string, content: string | Uint8Array): Promise<void>;
  appendFile(relPath: string, content: string | Uint8Array): Promise<void>;
  readFile(relPath: string): Promise<{ content: string; sizeBytes: number }>;
  readSample(relPath: string, maxBytes: number): Promise<string>;
  deleteFile(relPath: string): Promise<void>;
  listFiles(prefix?: string): Promise<WorkspaceFileEntry[]>;
  mkdir(relPath: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  zip(relPaths: string[], outRelPath: string): Promise<void>;
  resolve(relPath: string): string;
  destroy(): Promise<void>;
}
