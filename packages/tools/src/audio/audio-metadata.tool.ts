import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  fileName: z.string().default('input.audio'),
});

const Output = z.object({
  format: z.string(),
  durationSec: z.number().nullable(),
  bitRate: z.number().nullable(),
  sampleRate: z.number().nullable(),
  channels: z.number().nullable(),
  codec: z.string().nullable(),
});

export const AudioMetadataTool = defineTool({
  id: 'audio.metadata',
  name: 'Audio Metadata',
  description: 'Extracts audio metadata (format, duration, codec, bitrate) via ffprobe.',
  category: 'audio',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.fileName, Buffer.from(input.fileBase64, 'base64'));
    const res = await ctx.sandbox.exec([
      'ffprobe',
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      input.fileName,
    ]);
    if (res.exitCode !== 0) {
      return {
        format: 'unknown',
        durationSec: null,
        bitRate: null,
        sampleRate: null,
        channels: null,
        codec: null,
      };
    }
    try {
      const j = JSON.parse(res.stdout) as {
        format?: { format_name?: string; duration?: string; bit_rate?: string };
        streams?: Array<{
          codec_name?: string;
          sample_rate?: string;
          channels?: number;
          codec_type?: string;
        }>;
      };
      const audio = j.streams?.find((s) => s.codec_type === 'audio');
      return {
        format: j.format?.format_name ?? 'unknown',
        durationSec: j.format?.duration ? Number(j.format.duration) : null,
        bitRate: j.format?.bit_rate ? Number(j.format.bit_rate) : null,
        sampleRate: audio?.sample_rate ? Number(audio.sample_rate) : null,
        channels: audio?.channels ?? null,
        codec: audio?.codec_name ?? null,
      };
    } catch {
      return {
        format: 'unknown',
        durationSec: null,
        bitRate: null,
        sampleRate: null,
        channels: null,
        codec: null,
      };
    }
  },
});
