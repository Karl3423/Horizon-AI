import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import { columnsOf, dedupe } from './dataset-utils.js';
import { loadRows } from './load-rows.js';

const Input = z
  .object({
    data: z.unknown().optional(),
    csv: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    format: z.enum(['auto', 'csv', 'json']).default('auto'),
    delimiter: z.string().min(1).max(4).optional(),
    keys: z.array(z.string().min(1)).max(50).optional(),
    outputPath: z.string().min(1).max(512).optional(),
    outputFormat: z.enum(['json', 'csv']).default('json'),
  })
  .strict();

const Output = z
  .object({
    rows: z.array(z.record(z.string(), z.unknown())),
    rowCount: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataDedupeTool = defineTool({
  id: 'data.dedupe',
  name: 'Deduplicate Rows',
  description:
    'Removes duplicate rows from a CSV/JSON dataset, keeping the first occurrence. With `keys`, duplicates are determined by those fields only; otherwise the entire row is compared. Accepts inline `data`/`csv` or a workspace `sourcePath`. Returns the deduped rows and how many were removed.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const rows = await loadRows(ctx, input);
    const result = dedupe(rows, input.keys);

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      let buf: Buffer;
      if (input.outputFormat === 'csv') {
        const headers = columnsOf(result.rows);
        const matrix = [headers, ...result.rows.map((r) => headers.map((h) => r[h] ?? ''))];
        buf = Buffer.from(stringify(matrix, { delimiter: ',' }), 'utf8');
      } else {
        buf = Buffer.from(JSON.stringify(result.rows, null, 2), 'utf8');
      }
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return {
      rows: result.rows,
      rowCount: result.rows.length,
      removed: result.removed,
      outputPath,
      sizeBytes,
    };
  },
});
