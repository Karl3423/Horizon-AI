import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';
import { extname } from 'node:path';

const Input = z.object({
  /**
   * Workspace-relative path of the entrypoint to execute. The runtime is
   * picked from the file extension (.py -> python, .js/.mjs/.cjs -> node,
   * .ts/.tsx -> tsx, .sh -> bash). The file must already exist in the
   * workspace (typically written by `code.scaffold`).
   */
  entrypoint: z.string().min(1).max(512),
  stdin: z.string().optional(),
  args: z.array(z.string()).max(20).optional(),
  timeoutMs: z.number().int().positive().max(120_000).default(30_000),
});

const Output = z.object({
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
  entrypoint: z.string(),
  language: z.enum(['python', 'javascript', 'typescript', 'shell']),
});

interface RuntimePlan {
  /** Binary candidates, tried in order — first one that exists on PATH wins. */
  readonly binaries: ReadonlyArray<string>;
  readonly language: 'python' | 'javascript' | 'typescript' | 'shell';
  readonly kind: 'python' | 'node' | 'shell';
}

function pickRuntime(entrypoint: string): RuntimePlan {
  const ext = extname(entrypoint).toLowerCase();
  if (ext === '.py') {
    return {
      // Docker image ships `python`; macOS only ships `python3`.
      binaries: ['python', 'python3'],
      language: 'python',
      kind: 'python',
    };
  }
  if (ext === '.ts' || ext === '.tsx') {
    return {
      binaries: ['tsx', 'node'],
      language: 'typescript',
      kind: 'node',
    };
  }
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
    return {
      binaries: ['node'],
      language: 'javascript',
      kind: 'node',
    };
  }
  if (ext === '.sh' || ext === '.bash') {
    return {
      binaries: ['/bin/bash'],
      language: 'shell',
      kind: 'shell',
    };
  }
  throw new Error(
    `code.run cannot infer a runtime for ${entrypoint}. Supported extensions: .py, .js, .mjs, .cjs, .ts, .tsx, .sh, .bash`,
  );
}

/**
 * Probe candidate binaries on the sandbox PATH and return the first one
 * that resolves. Falls back to the first candidate if none can be probed
 * (so the underlying exec call surfaces the ENOENT to the user instead
 * of us guessing wrong).
 */
async function resolveBinary(
  sandbox: { exec: (cmd: string[]) => Promise<{ exitCode: number }> },
  candidates: ReadonlyArray<string>,
): Promise<string> {
  for (const bin of candidates) {
    if (bin.startsWith('/')) return bin;
    try {
      const r = await sandbox.exec(['/bin/sh', '-c', `command -v ${bin} >/dev/null 2>&1`]);
      if (r.exitCode === 0) return bin;
    } catch {
      // ignore — try next candidate
    }
  }
  return candidates[0] ?? '';
}

export const CodeRunTool = defineTool({
  id: 'code.run',
  name: 'Code Runner',
  description:
    'Unified code runner. Executes a workspace-relative entrypoint and picks the runtime from the file extension (.py -> python, .js -> node, .ts -> tsx, .sh -> bash). Use this for Python and Node code-execution goals; the file must already exist in the workspace (write it first via code.scaffold).',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'code-execution',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.workspace.readFile(input.entrypoint).catch(() => {
      throw new Error(
        `Entrypoint ${input.entrypoint} not found in workspace. Generate it first with code.scaffold or workspace.write_file.`,
      );
    });

    const plan = pickRuntime(input.entrypoint);
    const binary = await resolveBinary(ctx.sandbox, plan.binaries);
    const cmd = [binary, input.entrypoint, ...(input.args ?? [])];
    ctx.log('system', cmd.join(' '));
    // Always pass at least empty stdin closed with EOF so blocking reads
    // (Python `input()`, Node `readline`, etc.) fail fast with EOFError /
    // null instead of hanging for the full sandbox timeout (60s) on a
    // headless sandbox where no keyboard is attached. The caller can
    // still override with a real stdin payload via `input.stdin`.
    const stdin = input.stdin ?? '';
    const res = await runSafely(ctx.sandbox, cmd, stdin);
    if (res.stdout) ctx.log('stdout', res.stdout);
    if (res.stderr) ctx.log('stderr', res.stderr);

    if (ctx.mergeTaskContext) {
      ctx.mergeTaskContext({
        codeProject: {
          kind: plan.kind,
          entrypoint: input.entrypoint,
          executionOutput: {
            language: plan.language,
            exitCode: res.exitCode,
            stdout: res.stdout,
            stderr: res.stderr,
            durationMs: res.durationMs,
          },
        },
      });
    }

    return {
      exitCode: res.exitCode,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: res.durationMs,
      entrypoint: input.entrypoint,
      language: plan.language,
    };
  },
});

/**
 * Wrap `sandbox.exec` so that a missing runtime binary (ENOENT) or any
 * other spawn-time error becomes a result with non-zero exit code rather
 * than a thrown exception. This is what keeps the user-facing task
 * SUCCESSFUL (with a warning) when running on a host that lacks `python`
 * or `tsx` — the generated source code is still a valid deliverable.
 */
async function runSafely(
  sandbox: {
    exec: (
      cmd: string[],
      opts?: { stdin?: string },
    ) => Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }>;
  },
  cmd: string[],
  stdin?: string,
): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> {
  const startedAt = Date.now();
  try {
    return await sandbox.exec(cmd, stdin !== undefined ? { stdin } : undefined);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return {
      exitCode: 127,
      stdout: '',
      stderr: `runtime not available on the sandbox host: ${message}`,
      durationMs: Date.now() - startedAt,
    };
  }
}

