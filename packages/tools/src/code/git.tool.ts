import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  operation: z.enum(['clone', 'log', 'show', 'diff', 'ls-tree']),
  repoUrl: z.string().url().optional(),
  ref: z.string().optional(),
  path: z.string().optional(),
  maxLines: z.number().int().positive().max(5000).default(500),
});

const Output = z.object({
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
});

export const GitTool = defineTool({
  id: 'code.git',
  name: 'Git',
  description:
    'Performs read-only Git operations (clone, log, show, diff, ls-tree) inside the sandbox.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'web-browsing', // needs network egress to clone
  permissions: ['sandbox.exec', 'network.egress'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    let cmd: string[];
    switch (input.operation) {
      case 'clone':
        if (!input.repoUrl) throw new Error('repoUrl required for clone');
        cmd = ['git', 'clone', '--depth=1', input.repoUrl, 'repo'];
        break;
      case 'log':
        cmd = ['git', '-C', 'repo', 'log', '-n', String(input.maxLines), '--oneline'];
        break;
      case 'show':
        cmd = ['git', '-C', 'repo', 'show', input.ref ?? 'HEAD'];
        break;
      case 'diff':
        cmd = ['git', '-C', 'repo', 'diff', input.ref ?? 'HEAD'];
        break;
      case 'ls-tree':
        cmd = ['git', '-C', 'repo', 'ls-tree', '-r', input.ref ?? 'HEAD', input.path ?? ''];
        break;
    }
    ctx.log('system', cmd.join(' '));
    const res = await ctx.sandbox.exec(cmd);
    return {
      exitCode: res.exitCode,
      stdout: res.stdout.split('\n').slice(0, input.maxLines).join('\n'),
      stderr: res.stderr,
      durationMs: res.durationMs,
    };
  },
});
