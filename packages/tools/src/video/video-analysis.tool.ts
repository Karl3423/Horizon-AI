import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  fileName: z.string().default('input.video'),
});

const Output = z.object({
  durationSec: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  fps: z.number().nullable(),
  videoCodec: z.string().nullable(),
  audioCodec: z.string().nullable(),
  bitRate: z.number().nullable(),
});

export const VideoAnalysisTool = defineTool({
  id: 'video.analyze',
  name: 'Video Analysis',
  description: 'Inspects a video and returns codec/resolution/fps/duration via ffprobe.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write'],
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
        durationSec: null,
        width: null,
        height: null,
        fps: null,
        videoCodec: null,
        audioCodec: null,
        bitRate: null,
      };
    }
    try {
      const j = JSON.parse(res.stdout) as {
        format?: { duration?: string; bit_rate?: string };
        streams?: Array<{
          codec_type?: string;
          codec_name?: string;
          width?: number;
          height?: number;
          avg_frame_rate?: string;
        }>;
      };
      const v = j.streams?.find((s) => s.codec_type === 'video');
      const a = j.streams?.find((s) => s.codec_type === 'audio');
      const fps = v?.avg_frame_rate ? parseFraction(v.avg_frame_rate) : null;
      return {
        durationSec: j.format?.duration ? Number(j.format.duration) : null,
        width: v?.width ?? null,
        height: v?.height ?? null,
        fps,
        videoCodec: v?.codec_name ?? null,
        audioCodec: a?.codec_name ?? null,
        bitRate: j.format?.bit_rate ? Number(j.format.bit_rate) : null,
      };
    } catch {
      return {
        durationSec: null,
        width: null,
        height: null,
        fps: null,
        videoCodec: null,
        audioCodec: null,
        bitRate: null,
      };
    }
  },
});

function parseFraction(s: string): number | null {
  const [a, b] = s.split('/').map(Number);
  if (!a || !b) return null;
  return a / b;
}
