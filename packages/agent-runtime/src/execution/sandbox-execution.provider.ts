import type { SandboxProvider, SandboxSpec } from '@horizon/sandbox';
import { getProfile } from '@horizon/sandbox';
import type {
  ExecutionLanguage,
  ExecutionProvider,
  ExecutionRequest,
  ExecutionResult,
} from './execution-provider.js';

const ENTRYPOINTS: Record<ExecutionLanguage, string> = {
  python: '_exec.py',
  node: '_exec.js',
  shell: '_exec.sh',
};

/**
 * SandboxExecutionProvider — implements `ExecutionProvider` on top of the
 * existing `SandboxProvider` infrastructure. For each `run()` it spins
 * up an ephemeral sandbox bound to the task workspace, writes the code
 * to a hidden entrypoint file, executes it, and tears the sandbox down.
 *
 * This is the production-ready replacement for `NoopExecutionProvider`.
 * In Docker mode you get the hardened container; in the local Noop
 * provider you get host-spawn for development.
 */
export class SandboxExecutionProvider implements ExecutionProvider {
  readonly id = 'sandbox' as const;

  constructor(private readonly sandbox: SandboxProvider) {}

  get isAvailable(): boolean {
    return true;
  }

  async run(req: ExecutionRequest): Promise<ExecutionResult> {
    const profile = getProfile('code-execution');
    const baseSpec: SandboxSpec = {
      ...profile,
      ...(req.workspaceDir && { taskWorkspaceDir: req.workspaceDir }),
      ...(req.env && { env: { ...(profile.env ?? {}), ...req.env } }),
      ...(req.timeoutMs && {
        limits: { ...profile.limits, timeoutMs: req.timeoutMs },
      }),
    };
    const sbx = await this.sandbox.createSandbox(baseSpec);
    try {
      const entrypoint = ENTRYPOINTS[req.language];
      await sbx.writeFile(entrypoint, req.code);
      const cmd = pickCommand(req.language, entrypoint);
      const res = await sbx.exec(cmd, {
        ...(req.stdin && { stdin: req.stdin }),
        ...(req.signal && { signal: req.signal }),
      });
      return {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
        durationMs: res.durationMs,
      };
    } finally {
      await this.sandbox.destroySandbox(sbx.id).catch(() => {});
    }
  }

  async healthCheck(): Promise<{ ok: boolean; info?: Record<string, unknown> }> {
    const r = await this.sandbox.healthCheck();
    return { ok: r.ok, info: { provider: this.sandbox.id, ...r.info } };
  }
}

function pickCommand(language: ExecutionLanguage, entrypoint: string): string[] {
  switch (language) {
    case 'python':
      return ['python', entrypoint];
    case 'node':
      return ['node', entrypoint];
    case 'shell':
      return ['/bin/bash', entrypoint];
  }
}
