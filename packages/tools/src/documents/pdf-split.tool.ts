import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';

const RangeSchema = z
  .object({
    from: z.number().int().positive(),
    to: z.number().int().positive(),
  })
  .strict();

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    mode: z.enum(['pages', 'ranges']).default('pages'),
    ranges: z.array(RangeSchema).max(500).optional(),
    outputPrefix: z.string().min(1).max(400).default('split'),
  })
  .strict();

const Output = z
  .object({
    files: z.array(
      z.object({
        outputPath: z.string(),
        pageCount: z.number().int().nonnegative(),
        sizeBytes: z.number().int().nonnegative(),
      }),
    ),
  })
  .strict();

/**
 * Compute the zero-based, end-exclusive page index sets to extract.
 * `pages` mode yields one single-page chunk per page; `ranges` clamps the
 * provided 1-based inclusive ranges to the document and drops empties.
 */
export function planSplit(
  totalPages: number,
  mode: 'pages' | 'ranges',
  ranges?: ReadonlyArray<{ from: number; to: number }>,
): number[][] {
  if (mode === 'pages') {
    return Array.from({ length: totalPages }, (_v, i) => [i]);
  }
  if (!ranges || ranges.length === 0) {
    throw new Error('`ranges` is required when mode="ranges".');
  }
  const out: number[][] = [];
  for (const r of ranges) {
    const from = Math.max(1, Math.min(r.from, r.to));
    const to = Math.min(totalPages, Math.max(r.from, r.to));
    if (from > totalPages) continue;
    const indices: number[] = [];
    for (let p = from; p <= to; p++) indices.push(p - 1);
    if (indices.length > 0) out.push(indices);
  }
  if (out.length === 0) throw new Error('No pages selected by the given ranges.');
  return out;
}

export const PdfSplitTool = defineTool({
  id: 'document.pdf.split',
  name: 'Split PDF',
  description:
    'Splits a workspace PDF into multiple files. mode="pages" creates one file per page; mode="ranges" extracts the given 1-based inclusive page `ranges`. Output files are named `<outputPrefix>-N.pdf`.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.sourcePath)));
    const src = await PDFDocument.load(bytes);
    const plan = planSplit(src.getPageCount(), input.mode, input.ranges);

    const files: Array<{ outputPath: string; pageCount: number; sizeBytes: number }> = [];
    for (let i = 0; i < plan.length; i++) {
      const indices = plan[i]!;
      const doc = await PDFDocument.create();
      const pages = await doc.copyPages(src, indices);
      for (const p of pages) doc.addPage(p);
      const out = Buffer.from(await doc.save());
      const outputPath = assertSafeRelPath(`${input.outputPrefix}-${i + 1}.pdf`);
      await ctx.workspace.writeFile(outputPath, out);
      files.push({ outputPath, pageCount: indices.length, sizeBytes: out.byteLength });
    }
    return { files };
  },
});
