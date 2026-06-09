import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  inputName: z.string().default('in.video'),
  startSec: z.number().nonnegative(),
  durationSec: z.number().positive().max(3600),
  outputName: z.string().default('clip.mp4'),
});

const Output = z.object({ fileId: z.string(), sizeBytes: z.number(), sha256: z.string() });

export const VideoClipTool = defineTool({
  id: 'video.clip',
  name: 'Video Clip',
  description: 'Extracts a clip from a video using FFmpeg with stream copy when possible.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));
    const args = [
      'ffmpeg',
      '-y',
      '-ss',
      String(input.startSec),
      '-i',
      input.inputName,
      '-t',
      String(input.durationSec),
      '-c',
      'copy',
      input.outputName,
    ];
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg clip failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(input.outputName);
    const reg = await ctx.registerOutputFile({
      name: input.outputName,
      mime: 'video/mp4',
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
