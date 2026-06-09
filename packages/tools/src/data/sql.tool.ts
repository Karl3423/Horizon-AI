import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import alasql from 'alasql';
import { z } from 'zod';
import { type Row, columnsOf } from './dataset-utils.js';
import { type RowSource, loadRows } from './load-rows.js';

const TableName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'invalid table identifier')
  .max(64);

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
    query: z.string().min(1).max(20_000),
    tables: z.record(TableName, SourceSchema),
    maxRows: z.number().int().positive().max(1_000_000).default(10_000),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    columns: z.array(z.string()),
    rows: z.array(z.record(z.string(), z.unknown())),
    rowCount: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

const READ_ONLY = /^\s*(SELECT|WITH)\b/i;
const MUTATION = /\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|ATTACH|TRUNCATE|REPLACE|MERGE)\b/i;

export const DataSqlQueryTool = defineTool({
  id: 'data.sql.query',
  name: 'SQL Query (in-memory)',
  description:
    'Runs a read-only SQL query (SELECT/WITH only) over one or more in-memory tables loaded from CSV/JSON, using a pure-JS engine (alasql). Provide `tables` as a map of table name to a source (inline `data`/`csv` or workspace `sourcePath`); reference those names in the query. Supports joins, GROUP BY, aggregates, ORDER BY, etc. Optionally writes results to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    if (!READ_ONLY.test(input.query) || MUTATION.test(input.query)) {
      throw new Error('Only read-only SELECT/WITH queries are allowed.');
    }

    const names = Object.keys(input.tables);
    const loaded: Array<[string, Row[]]> = [];
    for (const name of names) {
      const rows = await loadRows(ctx, input.tables[name] as RowSource);
      loaded.push([name, rows]);
    }

    // Register tables in alasql's default database, then clean up afterwards.
    for (const [name] of loaded) alasql(`DROP TABLE IF EXISTS \`${name}\``);
    try {
      for (const [name, rows] of loaded) {
        alasql(`CREATE TABLE \`${name}\``);
        const table = alasql.tables[name];
        if (table) table.data = rows;
      }
      const raw = alasql(input.query) as unknown;
      const allRows: Row[] = Array.isArray(raw)
        ? (raw as Row[])
        : raw && typeof raw === 'object'
          ? [raw as Row]
          : [];
      const rows = allRows.slice(0, input.maxRows);
      const columns = columnsOf(rows);

      let outputPath: string | null = null;
      let sizeBytes: number | null = null;
      if (input.outputPath) {
        const buf = Buffer.from(JSON.stringify(rows, null, 2), 'utf8');
        await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
        outputPath = input.outputPath;
        sizeBytes = buf.byteLength;
      }
      return { columns, rows, rowCount: rows.length, outputPath, sizeBytes };
    } finally {
      for (const [name] of loaded) alasql(`DROP TABLE IF EXISTS \`${name}\``);
    }
  },
});
