import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { type AnnotationShape, buildAnnotationSvg } from './annotate-utils.js';
import { loadImageBytes } from './image-source.js';

const colorRe = /^#[0-9a-fA-F]{3,8}$|^[a-zA-Z]+$/;

const BoxSchema = z.object({
  type: z.literal('box'),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  color: z.string().regex(colorRe).optional(),
  strokeWidth: z.number().positive().max(100).optional(),
  fill: z.string().regex(colorRe).optional(),
});

const ArrowSchema = z.object({
  type: z.literal('arrow'),
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  color: z.string().regex(colorRe).optional(),
  strokeWidth: z.number().positive().max(100).optional(),
});

const TextSchema = z.object({
  type: z.literal('text'),
  x: z.number(),
  y: z.number(),
  text: z.string().min(1).max(500),
  color: z.string().regex(colorRe).optional(),
  fontSize: z.number().positive().max(512).optional(),
});

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512).optional(),
    fileBase64: z.string().max(50_000_000).optional(),
    shapes: z
      .array(z.discriminatedUnion('type', [BoxSchema, ArrowSchema, TextSchema]))
      .min(1)
      .max(500),
    outputPath: z.string().min(1).max(512).default('annotated.png'),
  })
  .strict()
  .refine((v) => v.sourcePath !== undefined || v.fileBase64 !== undefined, {
    message: 'Provide either `sourcePath` or `fileBase64`.',
  });

const Output = z
  .object({
    outputPath: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const ImageAnnotateTool = defineTool({
  id: 'image.annotate',
  name: 'Annotate Image',
  description:
    'Draws boxes, arrows and text labels onto an image by compositing a vector (SVG) overlay with sharp. Coordinates are in source-image pixels. Each shape takes an optional `color` (hex or CSS name) and `strokeWidth`/`fontSize`. Useful for highlighting regions, callouts, or labelling detections. Reads from a workspace `sourcePath` or `fileBase64` and writes a PNG to `outputPath`.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    const meta = await sharp(buf, { failOnError: false }).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width === 0 || height === 0) throw new Error('Could not determine image dimensions.');

    const svg = buildAnnotationSvg(width, height, input.shapes as AnnotationShape[]);
    const { data, info } = await sharp(buf, { failOnError: false })
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .png()
      .toBuffer({ resolveWithObject: true });

    const outRel = assertSafeRelPath(input.outputPath);
    await ctx.workspace.writeFile(outRel, data);
    return {
      outputPath: outRel,
      width: info.width,
      height: info.height,
      sizeBytes: data.byteLength,
    };
  },
});
