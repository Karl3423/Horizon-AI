import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
  })
  .strict();

const Output = z
  .object({
    sourcePath: z.string(),
    fileSizeBytes: z.number().int().nonnegative(),
    format: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    space: z.string().nullable(),
    channels: z.number().int().nonnegative(),
    depth: z.string().nullable(),
    density: z.number().nullable(),
    hasAlpha: z.boolean(),
    hasProfile: z.boolean(),
    isProgressive: z.boolean(),
    orientation: z.number().int().nullable(),
    pages: z.number().int().nullable(),
    chromaSubsampling: z.string().nullable(),
    hasExif: z.boolean(),
    exifBytes: z.number().int().nonnegative(),
  })
  .strict();

export const ImageMetadataTool = defineTool({
  id: 'image.metadata',
  name: 'Image Metadata',
  description:
    'Reads detailed metadata of an image file in the workspace via sharp: format, dimensions, color space, channels, bit depth, DPI density, alpha/ICC-profile flags, progressive flag, EXIF orientation, multi-frame page count, chroma subsampling, and whether EXIF is embedded. Use to inspect images before processing.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const abs = ctx.workspace.resolve(assertSafeRelPath(input.sourcePath));
    const bytes = await fs.readFile(abs);
    const meta = await sharp(bytes, { failOnError: false }).metadata();
    return {
      sourcePath: input.sourcePath,
      fileSizeBytes: bytes.byteLength,
      format: meta.format ?? 'unknown',
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      space: meta.space ?? null,
      channels: meta.channels ?? 0,
      depth: meta.depth ?? null,
      density: meta.density ?? null,
      hasAlpha: meta.hasAlpha ?? false,
      hasProfile: meta.hasProfile ?? false,
      isProgressive: meta.isProgressive ?? false,
      orientation: meta.orientation ?? null,
      pages: meta.pages ?? null,
      chromaSubsampling: meta.chromaSubsampling ?? null,
      hasExif: meta.exif != null,
      exifBytes: meta.exif ? meta.exif.byteLength : 0,
    };
  },
});
