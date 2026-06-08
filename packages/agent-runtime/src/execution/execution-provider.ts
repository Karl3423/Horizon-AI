/**
 * `ExecutionProvider` is the V1 abstraction for running arbitrary code
 * (Python / Node / Shell) inside an isolated environment that has access
 * to the task workspace.
 *
 * In V1 we do NOT implement an actual executor — only the interface plus a
 * Noop fallback exist. Future iterations can plug in:
 *   - a Docker-backed executor (uses `@horizon/sandbox` Docker provider)
 *   - a Firecracker executor
 *   - a remote function-as-a-service executor
 *   - a browser-automation runtime (e.g. Playwright sandbox)
 *
 * Keeping the surface minimal up-front means callers (the Planner, future
 * `code.python.run` re-wiring, and the autonomous-loop) can be authored
 * against the interface today without committing to a runtime.
 */

export type ExecutionLanguage = 'python' | 'node' | 'shell';

export interface ExecutionRequest {
  readonly language: ExecutionLanguage;
  readonly code: string;
  /**
   * Absolute path to the task workspace on the host. Implementations are
   * free to mount this read-write into the runtime so the executed code
   * can produce files that the orchestrator's deliverable-scan picks up.
   */
  readonly workspaceDir?: string;
  readonly timeoutMs?: number;
  /** Additional environment variables exposed to the runtime. */
  readonly env?: Readonly<Record<string, string>>;
  /** stdin payload if the runtime needs piped input. */
  readonly stdin?: string;
  readonly signal?: AbortSignal;
}

export interface ExecutionResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly durationMs: number;
  /**
   * Optional list of workspace-relative paths that the runtime knows it
   * produced (for runtimes that track file changes). Orchestrator will
   * still scan the workspace itself; this is a hint, not a contract.
   */
  readonly filesProduced?: ReadonlyArray<string>;
}

export interface ExecutionProvider {
  readonly id: string;
  /** True when the provider is configured and able to run code. */
  readonly isAvailable: boolean;
  run(req: ExecutionRequest): Promise<ExecutionResult>;
  healthCheck(): Promise<{ ok: boolean; info?: Record<string, unknown> }>;
}
