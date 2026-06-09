import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  command: z.string().min(1).max(8_000),
  timeoutMs: z.number().int().positive().max(120_000).default(30_000),
});

const Output = z.object({
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
});

export const ShellRunnerTool = defineTool({
  id: 'code.shell.run',
  name: 'Shell Runner',
  description: 'Runs a bash command line inside the sandbox. Allowed binaries only.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'code-execution',
  permissions: ['sandbox.exec'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    ctx.log('system', `$ ${input.command}`);
    const res = await ctx.sandbox.exec(['/bin/bash', '-l', '-c', input.command]);
    ctx.log('stdout', res.stdout);
    if (res.stderr) ctx.log('stderr', res.stderr);

    if (ctx.mergeTaskContext) {
      ctx.mergeTaskContext({
        codeProject: {
          kind: 'shell',
          entrypoint: '<inline shell>',
          executionOutput: {
            language: 'shell',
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
    };
  },
});
