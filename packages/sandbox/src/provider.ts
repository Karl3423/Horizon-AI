import type { SandboxId } from '@horizon/shared-utils';

/**
 * Provider-agnostic sandbox abstraction. Today: Docker. Tomorrow:
 * Firecracker microVMs without changing any caller code.
 */

export type NetworkProfile = 'none' | 'egress-allowlist' | 'full';

export interface SandboxLimits {
  readonly memoryMb: number;
  readonly cpus: number;
  readonly pids?: number;
  readonly diskMb?: number;
  readonly tmpfsMb?: number;
  readonly timeoutMs: number;
}

export interface SandboxSpec {
  readonly profile: string;
  readonly baseImage?: string;
  readonly limits: SandboxLimits;
  readonly network: NetworkProfile;
  readonly env?: Record<string, string>;
  readonly egressAllowlist?: readonly string[];
  readonly workspaceFiles?: ReadonlyArray<{ path: string; content: Buffer | string }>;
  readonly labels?: Record<string, string>;
  /**
   * Per-task host directory to bind-mount into the sandbox as `/workspace`
   * (RW). When set, sandbox tools (python/node/shell runners) see the same
   * files as the workspace.* tools, enabling end-to-end file workflows.
   */
  readonly taskWorkspaceDir?: string;
}

export interface ExecOptions {
  readonly cwd?: string;
  readonly env?: Record<string, string>;
  readonly user?: string;
  readonly signal?: AbortSignal;
  readonly stdin?: Buffer | string;
  readonly maxOutputBytes?: number;
}

export interface ExecResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
  readonly timedOut: boolean;
}

export interface LogChunk {
  readonly stream: 'stdout' | 'stderr';
  readonly data: string;
  readonly at: Date;
}

export interface Sandbox {
  readonly id: SandboxId;
  readonly workspaceDir: string;
  readonly profile: string;
  /**
   * Routable host:port (or hostname only — port comes from the caller)
   * where ports inside the sandbox can be reached from the API process.
   * - Docker:  the container's bridge IP (`NetworkSettings.IPAddress`)
   * - Noop:    `127.0.0.1` (the process runs on the host)
   * Set only after the sandbox is fully ready. May be omitted for
   * sandboxes that don't expose a network at all.
   */
  readonly networkAddress?: string;
  exec(cmd: string[], opts?: ExecOptions): Promise<ExecResult>;
  writeFile(path: string, content: Buffer | string): Promise<void>;
  readFile(path: string): Promise<Buffer>;
  listFiles(path?: string): Promise<readonly { name: string; sizeBytes: number; isDir: boolean }[]>;
  streamLogs(signal?: AbortSignal): AsyncIterable<LogChunk>;
  destroy(): Promise<void>;
}

export interface SandboxProvider {
  readonly id: 'docker' | 'firecracker' | 'noop';
  createSandbox(spec: SandboxSpec): Promise<Sandbox>;
  destroySandbox(id: SandboxId): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; info: Record<string, unknown> }>;
}
