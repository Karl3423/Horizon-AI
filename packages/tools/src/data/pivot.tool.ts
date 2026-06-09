import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import { type PivotSpec, pivot } from './dataset-utils.js';
import { loadRows } from './load-rows.js';

const Input = z
  .object({
    data: z.unknown().optional(),
    csv: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    format: z.enum(['auto', 'csv', 'json']).default('auto'),
    delimiter: z.string().min(1).max(4).optional(),
    index: z.array(z.string().min(1)).min(1).max(20),
    columns: z.string().min(1).optional(),
    valueField: z.string().min(1).optional(),
    agg: z.enum(['sum', 'avg', 'min', 'max', 'count', 'first']).default('sum'),
    outputPath: z.string().min(1).max(512).optional(),
    outputFormat: z.enum(['json', 'csv']).default('json'),
  })
  .strict();

const Output = z
  .object({
    headers: z.array(z.string()),
    rows: z.array(z.record(z.string(), z.unknown())),
    rowCount: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataPivotTool = defineTool({
  id: 'data.pivot',
  name: 'Pivot Table',
  description:
    'Builds a group-by pivot table from a CSV/JSON dataset. Rows are grouped by the `index` columns; set `columns` to spread a field into wide columns, or omit it for a single long-form `value` column. `valueField` + `agg` (sum/avg/min/max/count/first) control aggregation. Accepts inline `data`/`csv` or a workspace `sourcePath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const rows = await loadRows(ctx, input);
    const spec: PivotSpec = {
      index: input.index,
      agg: input.agg,
      ...(input.columns && { columns: input.columns }),
      ...(input.valueField && { valueField: input.valueField }),
    };
    const result = pivot(rows, spec);

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      let buf: Buffer;
      if (input.outputFormat === 'csv') {
        const matrix = [
          result.headers,
          ...result.rows.map((r) => result.headers.map((h) => r[h] ?? '')),
        ];
        buf = Buffer.from(stringify(matrix, { delimiter: ',' }), 'utf8');
      } else {
        buf = Buffer.from(JSON.stringify(result.rows, null, 2), 'utf8');
      }
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return {
      headers: result.headers,
      rows: result.rows,
      rowCount: result.rows.length,
      outputPath,
      sizeBytes,
    };
  },
});
