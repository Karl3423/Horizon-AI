import { defineTool } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';

const Input = z.object({
  fileBase64: z.string(),
});

const Output = z.object({
  width: z.number(),
  height: z.number(),
  format: z.string(),
  channels: z.number(),
  hasAlpha: z.boolean(),
  exif: z.record(z.unknown()).nullable(),
  averageColor: z.object({ r: z.number(), g: z.number(), b: z.number() }).nullable(),
});

export const ImageAnalysisTool = defineTool({
  id: 'image.analyze',
  name: 'Image Analysis',
  description: 'Analyzes basic image properties (dimensions, format, average color, EXIF).',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.read'],
  async execute(_ctx, input) {
    const buf = Buffer.from(input.fileBase64, 'base64');
    const img = sharp(buf, { failOnError: false });
    const meta = await img.metadata();
    let avg: { r: number; g: number; b: number } | null = null;
    try {
      const stats = await img.stats();
      const ch = stats.channels;
      if (ch && ch.length >= 3 && ch[0] && ch[1] && ch[2]) {
        avg = { r: Math.round(ch[0].mean), g: Math.round(ch[1].mean), b: Math.round(ch[2].mean) };
      }
    } catch {
      /* ignore */
    }
    return {
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      format: meta.format ?? 'unknown',
      channels: meta.channels ?? 0,
      hasAlpha: meta.hasAlpha ?? false,
      exif: meta.exif ? { hasExif: true } : null,
      averageColor: avg,
    };
  },
});
