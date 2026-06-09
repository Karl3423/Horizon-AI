import { defineTool } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';

const Input = z.object({
  /** Path to an existing image inside the workspace (preferred). */
  sourcePath: z.string().min(1).max(512).optional(),
  /** Alternative: base64-encoded image bytes (for callers without a workspace file). */
  fileBase64: z.string().optional(),
  outputPath: z.string().min(1).max(512).default('converted.png'),
  format: z.enum(['png', 'jpeg', 'webp', 'avif', 'gif', 'tiff']).default('png'),
  quality: z.number().int().min(1).max(100).default(85),
  resize: z
    .object({
      width: z.number().int().positive().max(8192).optional(),
      height: z.number().int().positive().max(8192).optional(),
      fit: z.enum(['cover', 'contain', 'fill', 'inside', 'outside']).default('inside'),
    })
    .optional(),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export const ImageConversionTool = defineTool({
  id: 'image.convert',
  name: 'Image Conversion',
  description:
    'Converts and resizes images using sharp. Reads from the workspace (`sourcePath`) or from base64, writes the result to `outputPath` inside the workspace.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    let buf: Buffer;
    if (input.sourcePath) {
      const abs = ctx.workspace.resolve(input.sourcePath);
      const fs = await import('node:fs/promises');
      buf = await fs.readFile(abs);
    } else if (input.fileBase64) {
      buf = Buffer.from(input.fileBase64, 'base64');
    } else {
      throw new Error('Either `sourcePath` or `fileBase64` must be provided.');
    }

    let pipeline = sharp(buf, { failOnError: false });
    if (input.resize) {
      pipeline = pipeline.resize({
        ...(input.resize.width !== undefined && { width: input.resize.width }),
        ...(input.resize.height !== undefined && { height: input.resize.height }),
        fit: input.resize.fit,
      });
    }
    const out = await pipeline.toFormat(input.format, { quality: input.quality }).toBuffer();
    await ctx.workspace.writeFile(input.outputPath, out);
    return { outputPath: input.outputPath, sizeBytes: out.byteLength };
  },
});
