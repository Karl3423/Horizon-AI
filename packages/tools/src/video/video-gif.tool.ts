import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    fileBase64: z.string(),
    inputName: z.string().default('in.video'),
    startSec: z.number().nonnegative().default(0),
    durationSec: z.number().positive().max(120).default(5),
    fps: z.number().int().positive().max(50).default(12),
    width: z.number().int().positive().max(1920).default(480),
    outputName: z.string().default('out.gif'),
  })
  .strict();

const Output = z
  .object({
    fileId: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    sha256: z.string(),
  })
  .strict();

export const VideoGifTool = defineTool({
  id: 'video.gif',
  name: 'Video to GIF',
  description:
    'Converts a clip of a video into an optimized animated GIF using FFmpeg single-pass palettegen/paletteuse (lanczos scaling) for high quality at small size. Control the segment with `startSec`/`durationSec` and the output with `fps` and `width` (aspect preserved). Runs inside the media-processing sandbox.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));

    const filter = `fps=${input.fps},scale=${input.width}:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse`;
    const args = [
      'ffmpeg',
      '-y',
      '-ss',
      String(input.startSec),
      '-t',
      String(input.durationSec),
      '-i',
      input.inputName,
      '-filter_complex',
      filter,
      '-loop',
      '0',
      input.outputName,
    ];
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg gif failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(input.outputName);
    const reg = await ctx.registerOutputFile({
      name: input.outputName,
      mime: 'image/gif',
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
