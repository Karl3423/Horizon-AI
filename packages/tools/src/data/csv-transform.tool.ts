import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import { type CsvTransform, parseCsv, transformCsv } from './csv-utils.js';

const FilterClause = z
  .object({
    column: z.string().min(1),
    op: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'startsWith']),
    value: z.union([z.string(), z.number()]),
  })
  .strict();

const AggMetric = z
  .object({
    column: z.string().min(1).optional(),
    op: z.enum(['sum', 'avg', 'min', 'max', 'count']),
    as: z.string().min(1),
  })
  .strict();

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512).optional(),
    csv: z.string().max(20_000_000).optional(),
    delimiter: z.string().min(1).max(4).default(','),
    outputPath: z.string().min(1).max(512).default('transformed.csv'),
    select: z.array(z.string().min(1)).max(200).optional(),
    where: z.array(FilterClause).max(50).optional(),
    sortBy: z.string().min(1).optional(),
    sortDir: z.enum(['asc', 'desc']).default('asc'),
    limit: z.number().int().positive().max(1_000_000).optional(),
    groupBy: z.array(z.string().min(1)).max(20).optional(),
    metrics: z.array(AggMetric).max(50).optional(),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    rowCount: z.number().int().nonnegative(),
    headers: z.array(z.string()),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const CsvTransformTool = defineTool({
  id: 'data.csv.transform',
  name: 'CSV Transform',
  description:
    'Filters, sorts, selects columns, limits, and/or aggregates (group-by with sum/avg/min/max/count) a CSV from the workspace (`sourcePath`) or inline (`csv`), and writes the result as a new CSV. Use `where` for row filters, `groupBy`+`metrics` for aggregation.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let text: string;
    if (input.sourcePath) {
      ({ content: text } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    } else if (input.csv !== undefined) {
      text = input.csv;
    } else {
      throw new Error('Either `sourcePath` or `csv` must be provided.');
    }

    const { rows } = parseCsv(text, input.delimiter);
    const transform: CsvTransform = {
      ...(input.select && { select: input.select }),
      ...(input.where && { where: input.where }),
      ...(input.sortBy && { sortBy: input.sortBy }),
      sortDir: input.sortDir,
      ...(input.limit !== undefined && { limit: input.limit }),
      ...(input.groupBy && { groupBy: input.groupBy }),
      ...(input.metrics && { metrics: input.metrics }),
    };
    const result = transformCsv(rows, transform);

    const matrix = [
      result.headers,
      ...result.rows.map((r) => result.headers.map((h) => r[h] ?? '')),
    ];
    const outCsv = stringify(matrix, { delimiter: input.delimiter });
    const buf = Buffer.from(outCsv, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      rowCount: result.rows.length,
      headers: result.headers,
      sizeBytes: buf.byteLength,
    };
  },
});
