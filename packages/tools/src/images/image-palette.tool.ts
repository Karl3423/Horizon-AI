import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { dominantColors } from './palette-utils.js';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512).optional(),
    fileBase64: z.string().optional(),
    colors: z.number().int().min(1).max(32).default(6),
    /** Downscale dimension used for sampling; larger = more accurate, slower. */
    sampleSize: z.number().int().min(16).max(256).default(96),
  })
  .strict();

const ColorSchema = z
  .object({
    hex: z.string(),
    rgb: z.object({ r: z.number().int(), g: z.number().int(), b: z.number().int() }).strict(),
    proportion: z.number(),
  })
  .strict();

const Output = z
  .object({
    colors: z.array(ColorSchema),
    dominant: z.string().nullable(),
  })
  .strict();

export const ImagePaletteTool = defineTool({
  id: 'image.palette',
  name: 'Image Color Palette',
  description:
    'Extracts the dominant colors from an image (workspace `sourcePath` or `fileBase64`) using sharp. Downsamples and quantizes pixels, returning the top `colors` as hex + RGB with their proportion of the image, and the single most dominant color. Use for theming, tagging, and design.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    let buf: Buffer;
    if (input.sourcePath) {
      const fs = await import('node:fs/promises');
      buf = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.sourcePath)));
    } else if (input.fileBase64) {
      buf = Buffer.from(input.fileBase64, 'base64');
    } else {
      throw new Error('Either `sourcePath` or `fileBase64` must be provided.');
    }

    const { data, info } = await sharp(buf, { failOnError: false })
      .resize(input.sampleSize, input.sampleSize, { fit: 'inside' })
      .raw()
      .toBuffer({ resolveWithObject: true });

    const colors = dominantColors(data, info.channels, input.colors);
    return { colors, dominant: colors[0]?.hex ?? null };
  },
});
