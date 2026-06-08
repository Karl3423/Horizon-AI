import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  inputFileBase64: z.string(),
  inputName: z.string().default('input.bin'),
  outputName: z.string().min(1).max(255),
  outputMime: z.string().default('application/octet-stream'),
  args: z.array(z.string()).min(1).max(50),
});

const Output = z.object({
  fileId: z.string(),
  exitCode: z.number(),
  stderrTail: z.string(),
  durationMs: z.number(),
});

export const FfmpegTool = defineTool({
  id: 'audio.ffmpeg',
  name: 'FFmpeg',
  description:
    'Runs an arbitrary FFmpeg command on a single input file inside the media-processing sandbox.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.inputFileBase64, 'base64'));
    const cmd = ['ffmpeg', '-y', '-i', input.inputName, ...input.args, input.outputName];
    ctx.log('system', `Running: ${cmd.join(' ')}`);
    const res = await ctx.sandbox.exec(cmd);
    if (res.exitCode !== 0) {
      return {
        fileId: '',
        exitCode: res.exitCode,
        stderrTail: res.stderr.slice(-2000),
        durationMs: res.durationMs,
      };
    }
    const out = await ctx.sandbox.readFile(input.outputName);
    const reg = await ctx.registerOutputFile({
      name: input.outputName,
      mime: input.outputMime,
      body: out,
    });
    return {
      fileId: reg.fileId,
      exitCode: 0,
      stderrTail: res.stderr.slice(-1000),
      durationMs: res.durationMs,
    };
  },
});
