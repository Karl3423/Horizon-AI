import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    fileBase64: z.string(),
    inputName: z.string().default('in.audio'),
    startSec: z.number().nonnegative().default(0),
    durationSec: z.number().positive().max(86_400).optional(),
    endSec: z.number().positive().max(86_400).optional(),
    format: z.enum(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']).default('mp3'),
    reencode: z.boolean().default(false),
  })
  .strict()
  .refine((v) => v.endSec === undefined || v.durationSec === undefined, {
    message: 'Provide either `durationSec` or `endSec`, not both.',
  })
  .refine((v) => v.endSec === undefined || v.endSec > v.startSec, {
    message: '`endSec` must be greater than `startSec`.',
  });

const Output = z
  .object({
    fileId: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    sha256: z.string(),
  })
  .strict();

export const AudioTrimTool = defineTool({
  id: 'audio.trim',
  name: 'Trim Audio',
  description:
    'Cuts a segment out of an audio file with FFmpeg. Specify `startSec` plus either `durationSec` or `endSec`. By default streams are copied (fast, lossless); set `reencode: true` to re-encode to the target `format` (needed for sample-accurate cuts or format changes). Runs inside the media-processing sandbox.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));

    const out = `trimmed.${input.format}`;
    const duration =
      input.durationSec ?? (input.endSec !== undefined ? input.endSec - input.startSec : undefined);
    const args = ['ffmpeg', '-y', '-ss', String(input.startSec), '-i', input.inputName];
    if (duration !== undefined) args.push('-t', String(duration));
    if (input.reencode) {
      // Let ffmpeg pick the default encoder for the container/extension.
    } else {
      args.push('-c', 'copy');
    }
    args.push(out);

    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg trim failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(out);
    const reg = await ctx.registerOutputFile({
      name: out,
      mime: `audio/${input.format}`,
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
