import { extname } from 'node:path';
import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  /**
   * Workspace-relative path of the Node entrypoint. Defaults to `app.js`.
   * `.js` runs via `node`; `.ts` / `.mjs` run via `tsx`. The file must
   * already exist in the workspace.
   */
  entrypoint: z.string().min(1).max(512).default('app.js'),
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
  language: z.enum(['javascript', 'typescript']),
});

export const NodeRunnerTool = defineTool({
  id: 'code.node.run',
  name: 'Node.js Runner',
  description:
    'Execute a JavaScript or TypeScript file that already lives in the workspace. Provide `entrypoint` (default `app.js`); `.ts` files run via tsx. Captures stdout/stderr.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'code-execution',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    const ext = extname(input.entrypoint).toLowerCase();
    let runner: 'node' | 'tsx';
    let language: 'javascript' | 'typescript';
    if (ext === '.ts' || ext === '.tsx') {
      runner = 'tsx';
      language = 'typescript';
    } else if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
      runner = 'node';
      language = 'javascript';
    } else {
      throw new Error(
        `code.node.run expects a .js/.mjs/.cjs/.ts/.tsx entrypoint (got ${input.entrypoint})`,
      );
    }
    await ctx.workspace.readFile(input.entrypoint).catch(() => {
      throw new Error(
        `Entrypoint ${input.entrypoint} not found in workspace. Generate it first with code.scaffold or workspace.write_file.`,
      );
    });

    // `tsx` is typically not on the host PATH outside of a pnpm exec context;
    // fall back to `node` (which now natively executes TS via --experimental
    // type-strip in 22.6+) so the task survives on a bare host.
    let binary = runner;
    if (runner === 'tsx') {
      try {
        const probe = await ctx.sandbox.exec(['/bin/sh', '-c', 'command -v tsx >/dev/null 2>&1']);
        if (probe.exitCode !== 0) binary = 'node';
      } catch {
        binary = 'node';
      }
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
        stderr: `node runtime not available: ${e instanceof Error ? e.message : String(e)}`,
        durationMs: Date.now() - startedAt,
      };
    }
    if (res.stdout) ctx.log('stdout', res.stdout);
    if (res.stderr) ctx.log('stderr', res.stderr);

    if (ctx.mergeTaskContext) {
      ctx.mergeTaskContext({
        codeProject: {
          kind: 'node',
          entrypoint: input.entrypoint,
          executionOutput: {
            language,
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
      language,
    };
  },
});
