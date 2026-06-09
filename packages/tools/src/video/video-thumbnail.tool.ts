import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    fileBase64: z.string(),
    inputName: z.string().default('in.video'),
    timestamps: z.array(z.number().nonnegative()).min(1).max(50).default([0]),
    format: z.enum(['png', 'jpg']).default('png'),
    width: z.number().int().positive().max(7680).optional(),
  })
  .strict();

const Output = z
  .object({
    frames: z.array(
      z.object({
        timestamp: z.number().nonnegative(),
        fileId: z.string(),
        sizeBytes: z.number().int().nonnegative(),
        sha256: z.string(),
      }),
    ),
  })
  .strict();

export const VideoThumbnailTool = defineTool({
  id: 'video.thumbnail',
  name: 'Video Thumbnail',
  description:
    'Extracts one or more poster frames from a video at the given `timestamps` (seconds) using FFmpeg, returning each frame as a registered PNG/JPG image. Optionally downscale to `width` (aspect preserved). Runs inside the media-processing sandbox.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));

    const mime = input.format === 'jpg' ? 'image/jpeg' : 'image/png';
    const frames: Array<{ timestamp: number; fileId: string; sizeBytes: number; sha256: string }> =
      [];

    for (let i = 0; i < input.timestamps.length; i++) {
      const ts = input.timestamps[i]!;
      const out = `frame_${i}.${input.format}`;
      const args = ['ffmpeg', '-y', '-ss', String(ts), '-i', input.inputName, '-frames:v', '1'];
      if (input.width) args.push('-vf', `scale=${input.width}:-1`);
      args.push(out);
      const res = await ctx.sandbox.exec(args);
      if (res.exitCode !== 0)
        throw new Error(`ffmpeg thumbnail failed at ${ts}s: ${res.stderr.slice(-400)}`);
      const buf = await ctx.sandbox.readFile(out);
      const reg = await ctx.registerOutputFile({ name: out, mime, body: buf });
      frames.push({
        timestamp: ts,
        fileId: reg.fileId,
        sizeBytes: reg.sizeBytes,
        sha256: reg.sha256,
      });
    }

    return { frames };
  },
});
