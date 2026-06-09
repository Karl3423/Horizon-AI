import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { loadImageBytes } from './image-source.js';

const Input = z
  .object({
    sources: z
      .array(
        z
          .object({
            sourcePath: z.string().min(1).max(512).optional(),
            fileBase64: z.string().max(50_000_000).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(64),
    columns: z.number().int().positive().max(16).default(2),
    cellWidth: z.number().int().positive().max(4000).default(400),
    cellHeight: z.number().int().positive().max(4000).default(400),
    gap: z.number().int().nonnegative().max(200).default(8),
    background: z
      .string()
      .regex(/^#[0-9a-fA-F]{3,8}$/)
      .default('#ffffff'),
    outputPath: z.string().min(1).max(512).default('collage.png'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    cells: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export interface GridLayout {
  readonly width: number;
  readonly height: number;
  readonly positions: ReadonlyArray<{ left: number; top: number }>;
}

/** Compute canvas size and per-cell top-left offsets for a fixed-cell grid. */
export function gridLayout(
  count: number,
  columns: number,
  cellW: number,
  cellH: number,
  gap: number,
): GridLayout {
  const cols = Math.max(1, Math.min(columns, count));
  const rows = Math.ceil(count / cols);
  const width = cols * cellW + (cols + 1) * gap;
  const height = rows * cellH + (rows + 1) * gap;
  const positions: Array<{ left: number; top: number }> = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    positions.push({ left: gap + c * (cellW + gap), top: gap + r * (cellH + gap) });
  }
  return { width, height, positions };
}

export const ImageCollageTool = defineTool({
  id: 'image.collage',
  name: 'Image Collage',
  description:
    'Arranges multiple images into a grid (montage). Each image is cover-fitted into a fixed cell; the canvas size is derived from `columns`, cell size, and `gap`. Output is a single PNG.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const layout = gridLayout(
      input.sources.length,
      input.columns,
      input.cellWidth,
      input.cellHeight,
      input.gap,
    );

    const composites: sharp.OverlayOptions[] = [];
    for (let i = 0; i < input.sources.length; i++) {
      const buf = await loadImageBytes(ctx, input.sources[i]!);
      const cell = await sharp(buf, { failOnError: false })
        .resize({ width: input.cellWidth, height: input.cellHeight, fit: 'cover' })
        .toBuffer();
      const pos = layout.positions[i]!;
      composites.push({ input: cell, left: pos.left, top: pos.top });
    }

    const { data, info } = await sharp({
      create: {
        width: layout.width,
        height: layout.height,
        channels: 4,
        background: input.background,
      },
    })
      .composite(composites)
      .png()
      .toBuffer({ resolveWithObject: true });

    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), data);
    return {
      outputPath: input.outputPath,
      width: info.width,
      height: info.height,
      cells: input.sources.length,
      sizeBytes: data.byteLength,
    };
  },
});
