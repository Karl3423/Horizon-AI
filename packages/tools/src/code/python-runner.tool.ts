import { extname } from 'node:path';
import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  /**
   * Workspace-relative path of the Python entrypoint to execute.
   * Defaults to `main.py`. The file must already exist in the workspace
   * (typically written by `code.scaffold` or `workspace.write_file`).
   */
  entrypoint: z.string().min(1).max(512).default('main.py'),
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
  language: z.literal('python'),
});

export const PythonRunnerTool = defineTool({
  id: 'code.python.run',
  name: 'Python Runner',
  description:
    'Execute a Python 3.12 script that already lives in the workspace. Provide `entrypoint` (default `main.py`). The sandbox sees the same files as the workspace.* tools, so the script can import siblings and read/write workspace files. Captures stdout/stderr.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'code-execution',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    if (extname(input.entrypoint).toLowerCase() !== '.py') {
      throw new Error(`code.python.run expects a .py entrypoint (got ${input.entrypoint})`);
    }
    await ctx.workspace.readFile(input.entrypoint).catch(() => {
      throw new Error(
        `Entrypoint ${input.entrypoint} not found in workspace. Generate it first with code.scaffold or workspace.write_file.`,
      );
    });

    // Docker image ships `python`; macOS host only ships `python3`.
    let binary = 'python';
    try {
      const probe = await ctx.sandbox.exec(['/bin/sh', '-c', 'command -v python >/dev/null 2>&1']);
      if (probe.exitCode !== 0) binary = 'python3';
    } catch {
      binary = 'python3';
    }
    const cmd = [binary, input.entrypoint, ...(input.args ?? [])];
    ctx.log('system', cmd.join(' '));
    const startedAt = Date.now();
    let res: { exitCode: number; stdout: string; stderr: string; durationMs: number };
    try {
      res = await ctx.sandbox.exec(cmd, {
        ...(input.stdin && { stdin: input.stdin }),
      });
    } catch (e) {
      res = {
        exitCode: 127,
        stdout: '',
        stderr: `python runtime not available: ${e instanceof Error ? e.message : String(e)}`,
        durationMs: Date.now() - startedAt,
      };
    }
    if (res.stdout) ctx.log('stdout', res.stdout);
    if (res.stderr) ctx.log('stderr', res.stderr);

    if (ctx.mergeTaskContext) {
      ctx.mergeTaskContext({
        codeProject: {
          kind: 'python',
          entrypoint: input.entrypoint,
          executionOutput: {
            language: 'python',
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
      language: 'python' as const,
    };
  },
});
