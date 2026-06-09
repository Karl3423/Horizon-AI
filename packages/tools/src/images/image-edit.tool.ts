import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { loadImageBytes } from './image-source.js';

const SourceFields = {
  sourcePath: z.string().min(1).max(512).optional(),
  fileBase64: z.string().max(50_000_000).optional(),
};

const OutputSchema = z
  .object({
    outputPath: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

async function writeResult(
  ctx: Parameters<typeof loadImageBytes>[0],
  pipeline: sharp.Sharp,
  outputPath: string,
): Promise<z.infer<typeof OutputSchema>> {
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  await ctx.workspace.writeFile(assertSafeRelPath(outputPath), data);
  return { outputPath, width: info.width, height: info.height, sizeBytes: data.byteLength };
}

export const ImageResizeTool = defineTool({
  id: 'image.resize',
  name: 'Resize Image',
  description:
    'Resizes an image (from the workspace or base64) to the given width/height using sharp. `fit` controls aspect-ratio behavior; omit one dimension to scale proportionally.',
  category: 'images',
  inputSchema: z
    .object({
      ...SourceFields,
      width: z.number().int().positive().max(16384).optional(),
      height: z.number().int().positive().max(16384).optional(),
      fit: z.enum(['cover', 'contain', 'fill', 'inside', 'outside']).default('inside'),
      outputPath: z.string().min(1).max(512).default('resized.png'),
    })
    .strict()
    .refine((v) => v.width !== undefined || v.height !== undefined, {
      message: 'Provide at least one of width/height.',
    }),
  outputSchema: OutputSchema,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    const pipeline = sharp(buf, { failOnError: false }).resize({
      ...(input.width !== undefined && { width: input.width }),
      ...(input.height !== undefined && { height: input.height }),
      fit: input.fit,
    });
    return writeResult(ctx, pipeline, input.outputPath);
  },
});

export const ImageCropTool = defineTool({
  id: 'image.crop',
  name: 'Crop Image',
  description:
    'Extracts a rectangular region (left, top, width, height) from an image using sharp.',
  category: 'images',
  inputSchema: z
    .object({
      ...SourceFields,
      left: z.number().int().nonnegative().max(16384),
      top: z.number().int().nonnegative().max(16384),
      width: z.number().int().positive().max(16384),
      height: z.number().int().positive().max(16384),
      outputPath: z.string().min(1).max(512).default('cropped.png'),
    })
    .strict(),
  outputSchema: OutputSchema,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    const pipeline = sharp(buf, { failOnError: false }).extract({
      left: input.left,
      top: input.top,
      width: input.width,
      height: input.height,
    });
    return writeResult(ctx, pipeline, input.outputPath);
  },
});

export const ImageRotateTool = defineTool({
  id: 'image.rotate',
  name: 'Rotate / Flip Image',
  description:
    'Rotates an image by `angle` degrees (filling new corners with `background`) and optionally flips/flops it.',
  category: 'images',
  inputSchema: z
    .object({
      ...SourceFields,
      angle: z.number().min(-360).max(360).default(90),
      background: z
        .string()
        .regex(/^#[0-9a-fA-F]{3,8}$/)
        .default('#00000000'),
      flip: z.boolean().default(false),
      flop: z.boolean().default(false),
      outputPath: z.string().min(1).max(512).default('rotated.png'),
    })
    .strict(),
  outputSchema: OutputSchema,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    let pipeline = sharp(buf, { failOnError: false }).rotate(input.angle, {
      background: input.background,
    });
    if (input.flip) pipeline = pipeline.flip();
    if (input.flop) pipeline = pipeline.flop();
    return writeResult(ctx, pipeline, input.outputPath);
  },
});

export const ImageThumbnailTool = defineTool({
  id: 'image.thumbnail',
  name: 'Thumbnail',
  description:
    'Generates a square (or `size`×`size`) cover-cropped thumbnail of an image, written as PNG/JPEG/WebP.',
  category: 'images',
  inputSchema: z
    .object({
      ...SourceFields,
      size: z.number().int().positive().max(2048).default(256),
      format: z.enum(['png', 'jpeg', 'webp']).default('png'),
      outputPath: z.string().min(1).max(512).default('thumbnail.png'),
    })
    .strict(),
  outputSchema: OutputSchema,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    const pipeline = sharp(buf, { failOnError: false })
      .resize({ width: input.size, height: input.size, fit: 'cover' })
      .toFormat(input.format);
    return writeResult(ctx, pipeline, input.outputPath);
  },
});
