import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';

const Input = z
  .object({
    sourcePaths: z.array(z.string().min(1).max(512)).min(2).max(200),
    outputPath: z.string().min(1).max(512).default('merged.pdf'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    pageCount: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

async function readWorkspaceBytes(
  resolve: (p: string) => string,
  relPath: string,
): Promise<Buffer> {
  const fs = await import('node:fs/promises');
  return fs.readFile(resolve(assertSafeRelPath(relPath)));
}

export const PdfMergeTool = defineTool({
  id: 'document.pdf.merge',
  name: 'Merge PDFs',
  description:
    'Concatenates two or more PDF files from the workspace (in the given order) into a single PDF written to `outputPath`.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const merged = await PDFDocument.create();
    for (const rel of input.sourcePaths) {
      const bytes = await readWorkspaceBytes(ctx.workspace.resolve.bind(ctx.workspace), rel);
      const src = await PDFDocument.load(bytes);
      const pages = await merged.copyPages(src, src.getPageIndices());
      for (const p of pages) merged.addPage(p);
    }
    const out = Buffer.from(await merged.save());
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), out);
    return {
      outputPath: input.outputPath,
      pageCount: merged.getPageCount(),
      sizeBytes: out.byteLength,
    };
  },
});
