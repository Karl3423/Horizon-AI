import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  fileName: z.string().default('input.mp4'),
  language: z.string().optional(),
  model: z.string().default('base'),
});

const Output = z.object({
  fileId: z.string(),
  format: z.literal('srt'),
  segmentCount: z.number(),
});

export const SubtitleTool = defineTool({
  id: 'video.subtitle',
  name: 'Video Subtitles',
  description: 'Generates SRT subtitles for a video using Whisper.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.fileName, Buffer.from(input.fileBase64, 'base64'));
    const cmd = [
      'whisper',
      input.fileName,
      '--model',
      input.model,
      '--output_format',
      'srt',
      ...(input.language ? ['--language', input.language] : []),
    ];
    const res = await ctx.sandbox.exec(cmd);
    if (res.exitCode !== 0) throw new Error(`Whisper failed: ${res.stderr.slice(-400)}`);
    const srtName = `${input.fileName.replace(/\.[^.]+$/, '')}.srt`;
    const srt = await ctx.sandbox.readFile(srtName);
    const segments = (srt.toString('utf8').match(/\n\n/g)?.length ?? 0) + 1;
    const reg = await ctx.registerOutputFile({
      name: srtName,
      mime: 'application/x-subrip',
      body: srt,
    });
    return { fileId: reg.fileId, format: 'srt' as const, segmentCount: segments };
  },
});
