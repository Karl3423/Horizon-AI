import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
  inputName: z.string().default('in.video'),
  outputFormat: z.enum(['mp4', 'mkv', 'webm', 'mov', 'gif']),
  videoBitrateKbps: z.number().int().positive().max(50_000).optional(),
  audioBitrateKbps: z.number().int().positive().max(1000).optional(),
  width: z.number().int().positive().max(8192).optional(),
  height: z.number().int().positive().max(8192).optional(),
  fps: z.number().positive().max(120).optional(),
});

const Output = z.object({ fileId: z.string(), sizeBytes: z.number(), sha256: z.string() });

export const VideoConversionTool = defineTool({
  id: 'video.convert',
  name: 'Video Conversion',
  description: 'Converts a video to another format/resolution/bitrate with FFmpeg.',
  category: 'video',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'media-processing',
  permissions: ['sandbox.exec', 'fs.read', 'fs.write', 'storage.write'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    await ctx.sandbox.writeFile(input.inputName, Buffer.from(input.fileBase64, 'base64'));
    const out = `out.${input.outputFormat}`;
    const args: string[] = ['ffmpeg', '-y', '-i', input.inputName];
    if (input.width || input.height) {
      args.push('-vf', `scale=${input.width ?? -1}:${input.height ?? -1}`);
    }
    if (input.fps) args.push('-r', String(input.fps));
    if (input.videoBitrateKbps) args.push('-b:v', `${input.videoBitrateKbps}k`);
    if (input.audioBitrateKbps) args.push('-b:a', `${input.audioBitrateKbps}k`);
    if (input.outputFormat === 'gif') args.push('-an');
    args.push(out);
    const res = await ctx.sandbox.exec(args);
    if (res.exitCode !== 0) throw new Error(`ffmpeg failed: ${res.stderr.slice(-400)}`);
    const buf = await ctx.sandbox.readFile(out);
    const reg = await ctx.registerOutputFile({
      name: out,
      mime: mimeFor(input.outputFormat),
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});

function mimeFor(fmt: string): string {
  switch (fmt) {
    case 'mp4':
      return 'video/mp4';
    case 'mkv':
      return 'video/x-matroska';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    case 'gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}
