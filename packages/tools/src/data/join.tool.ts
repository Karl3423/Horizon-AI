import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { stringify } from 'csv-stringify/sync';
import { z } from 'zod';
import { type JoinSpec, columnsOf, joinRows } from './dataset-utils.js';
import { type RowSource, loadRows } from './load-rows.js';

const SourceSchema = z
  .object({
    data: z.unknown().optional(),
    csv: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    format: z.enum(['auto', 'csv', 'json']).default('auto'),
    delimiter: z.string().min(1).max(4).optional(),
  })
  .strict();

const Input = z
  .object({
    left: SourceSchema,
    right: SourceSchema,
    on: z.array(z.string().min(1)).max(20).optional(),
    leftOn: z.array(z.string().min(1)).max(20).optional(),
    rightOn: z.array(z.string().min(1)).max(20).optional(),
    type: z.enum(['inner', 'left', 'right', 'outer']).default('inner'),
    rightSuffix: z.string().min(1).max(20).default('_right'),
    outputPath: z.string().min(1).max(512).optional(),
    outputFormat: z.enum(['json', 'csv']).default('json'),
  })
  .strict();

const Output = z
  .object({
    rows: z.array(z.record(z.string(), z.unknown())),
    rowCount: z.number().int().nonnegative(),
    matched: z.number().int().nonnegative(),
    leftUnmatched: z.number().int().nonnegative(),
    rightUnmatched: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataJoinTool = defineTool({
  id: 'data.join',
  name: 'Join Datasets',
  description:
    'Joins two CSV/JSON datasets (`left`, `right`) on key columns. Use `on` for shared key names, or `leftOn`/`rightOn` for differing names. Supports inner/left/right/outer joins; colliding right-side columns get `rightSuffix`. Each dataset is inline `data`/`csv` or a workspace `sourcePath`. Optionally writes the result to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const leftOn = input.leftOn ?? input.on;
    const rightOn = input.rightOn ?? input.on;
    if (!leftOn || !rightOn) {
      throw new Error('Provide `on` (shared keys) or both `leftOn` and `rightOn`.');
    }

    const left = await loadRows(ctx, input.left as RowSource);
    const right = await loadRows(ctx, input.right as RowSource);
    const spec: JoinSpec = { leftOn, rightOn, type: input.type, rightSuffix: input.rightSuffix };
    const result = joinRows(left, right, spec);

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
      matched: result.matched,
      leftUnmatched: result.leftUnmatched,
      rightUnmatched: result.rightUnmatched,
      outputPath,
      sizeBytes,
    };
  },
});
