import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  image: z.string().min(1),
  cmd: z.array(z.string()).min(1).max(64),
  env: z.record(z.string()).optional(),
  workspaceBase64: z.string().optional(),
  timeoutMs: z.number().int().positive().max(120_000).default(60_000),
});

const Output = z.object({
  exitCode: z.number(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number(),
});

export const DockerRunnerTool = defineTool({
  id: 'code.docker.run',
  name: 'Docker Runner',
  description:
    'Runs an ephemeral Docker container for a one-off command (used internally by the sandbox layer). Requires admin permission.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: false,
  permissions: ['sandbox.exec'],
  async execute(ctx, input) {
    const sbx = await ctx.sandboxProvider.createSandbox({
      profile: 'code-execution',
      baseImage: input.image,
      limits: { memoryMb: 1024, cpus: 1, timeoutMs: input.timeoutMs },
      network: 'none',
      env: input.env ?? {},
    });
    try {
      const res = await sbx.exec(input.cmd);
      return {
        exitCode: res.exitCode,
        stdout: res.stdout,
        stderr: res.stderr,
        durationMs: res.durationMs,
      };
    } finally {
      await sbx.destroy().catch(() => {});
    }
  },
});
