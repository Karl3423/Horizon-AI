import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    fileBase64: z.string(),
    inputName: z.string().default('in.audio'),
    integratedLufs: z.number().min(-70).max(-5).default(-16),
    truePeakDb: z.number().min(-9).max(0).default(-1.5),
    loudnessRange: z.number().positive().max(50).default(11),
    format: z.enum(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']).default('mp3'),
  })
  .strict();

const Output = z
  .object({
    fileId: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    sha256: z.string(),
  })
  .strict();

export const AudioNormalizeTool = defineTool({
  id: 'audio.normalize',
  name: 'Normalize Audio Loudness',
  description:
    'Loudness-normalizes audio to the EBU R128 standard using FFmpeg `loudnorm`. Defaults target -16 LUFS integrated, -1.5 dBTP true peak and 11 LU loudness range (good for podcasts/streaming). Adjust `integratedLufs`, `truePeakDb`, `loudnessRange` as needed. Runs inside the media-processing sandbox.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));

    const out = `normalized.${input.format}`;
    const loudnorm = `loudnorm=I=${input.integratedLufs}:TP=${input.truePeakDb}:LRA=${input.loudnessRange}`;
    const args = ['ffmpeg', '-y', '-i', input.inputName, '-af', loudnorm, out];
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg loudnorm failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(out);
    const reg = await ctx.registerOutputFile({
      name: out,
      mime: `audio/${input.format}`,
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
