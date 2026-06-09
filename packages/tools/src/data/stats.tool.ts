import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { describe } from './dataset-utils.js';
import { loadRows } from './load-rows.js';

const Input = z
  .object({
    data: z.unknown().optional(),
    csv: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    format: z.enum(['auto', 'csv', 'json']).default('auto'),
    delimiter: z.string().min(1).max(4).optional(),
    columns: z.array(z.string().min(1)).max(500).optional(),
    quantiles: z.array(z.number().min(0).max(1)).max(20).default([0.25, 0.5, 0.75]),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const ColumnStatsSchema = z
  .object({
    column: z.string(),
    count: z.number().int().nonnegative(),
    numericCount: z.number().int().nonnegative(),
    nullCount: z.number().int().nonnegative(),
    distinctCount: z.number().int().nonnegative(),
    min: z.number().nullable(),
    max: z.number().nullable(),
    mean: z.number().nullable(),
    median: z.number().nullable(),
    stddev: z.number().nullable(),
    quantiles: z.record(z.string(), z.number()).nullable(),
  })
  .strict();

const Output = z
  .object({
    rowCount: z.number().int().nonnegative(),
    columns: z.array(ColumnStatsSchema),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataStatsTool = defineTool({
  id: 'data.stats',
  name: 'Describe Dataset',
  description:
    'Computes descriptive statistics per column (count, null/distinct counts, min, max, mean, median, sample standard deviation, and quantiles) for a CSV or JSON dataset. Accepts inline `data`/`csv` or a workspace `sourcePath`. Optionally writes the full report to `outputPath` as JSON.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const rows = await loadRows(ctx, input);
    const columns = describe(rows, input.columns, input.quantiles);

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(JSON.stringify({ rowCount: rows.length, columns }, null, 2), 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return { rowCount: rows.length, columns, outputPath, sizeBytes };
  },
});
