import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    outputPath: z.string().min(1).max(512),
    /** Target encoder; "auto" keeps the source format. */
    format: z.enum(['auto', 'jpeg', 'png', 'webp', 'avif']).default('auto'),
    quality: z.number().int().min(1).max(100).default(80),
    lossless: z.boolean().default(false),
    /** Strip EXIF/metadata to shrink the file further (default true). */
    stripMetadata: z.boolean().default(true),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    format: z.string(),
    originalBytes: z.number().int().nonnegative(),
    compressedBytes: z.number().int().nonnegative(),
    savedBytes: z.number().int(),
    ratio: z.number(),
  })
  .strict();

export const ImageCompressTool = defineTool({
  id: 'image.compress',
  name: 'Compress Image',
  description:
    'Re-encodes an image to reduce file size using sharp. Choose the output `format` (or "auto" to keep the source format) and set `quality` (or `lossless` for png/webp/avif). Optionally strips metadata. Returns original vs compressed byte sizes and the savings ratio.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const abs = ctx.workspace.resolve(assertSafeRelPath(input.sourcePath));
    const bytes = await fs.readFile(abs);
    const originalBytes = bytes.byteLength;

    let pipeline = sharp(bytes, { failOnError: false });
    if (!input.stripMetadata) pipeline = pipeline.keepMetadata();

    const meta = await sharp(bytes, { failOnError: false }).metadata();
    const target = input.format === 'auto' ? (meta.format ?? 'jpeg') : input.format;

    switch (target) {
      case 'png':
        pipeline = pipeline.png({
          quality: input.quality,
          compressionLevel: 9,
          ...(input.lossless && { palette: false }),
        });
        break;
      case 'webp':
        pipeline = pipeline.webp({ quality: input.quality, lossless: input.lossless });
        break;
      case 'avif':
        pipeline = pipeline.avif({ quality: input.quality, lossless: input.lossless });
        break;
      case 'jpeg':
      case 'jpg':
        pipeline = pipeline.jpeg({ quality: input.quality, mozjpeg: true });
        break;
      default:
        pipeline = pipeline.toFormat('jpeg', { quality: input.quality });
    }

    const out = await pipeline.toBuffer();
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), out);
    const compressedBytes = out.byteLength;
    return {
      outputPath: input.outputPath,
      format: target === 'jpg' ? 'jpeg' : target,
      originalBytes,
      compressedBytes,
      savedBytes: originalBytes - compressedBytes,
      ratio: originalBytes > 0 ? Math.round((compressedBytes / originalBytes) * 1000) / 1000 : 0,
    };
  },
});
