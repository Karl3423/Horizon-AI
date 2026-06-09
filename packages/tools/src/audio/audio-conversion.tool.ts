import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  inputName: z.string().default('in.audio'),
  format: z.enum(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']),
  bitrateKbps: z.number().int().positive().max(1000).optional(),
  sampleRate: z.number().int().positive().max(192_000).optional(),
});

const Output = z.object({
  fileId: z.string(),
  sizeBytes: z.number(),
  sha256: z.string(),
});

export const AudioConversionTool = defineTool({
  id: 'audio.convert',
  name: 'Audio Conversion',
  description: 'Converts audio between formats with optional bitrate/sample-rate.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));
    const out = `out.${input.format}`;
    const args = ['ffmpeg', '-y', '-i', input.inputName];
    if (input.sampleRate) args.push('-ar', String(input.sampleRate));
    if (input.bitrateKbps) args.push('-b:a', `${input.bitrateKbps}k`);
    args.push(out);
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(out);
    const reg = await ctx.registerOutputFile({
      name: out,
      mime: `audio/${input.format}`,
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
