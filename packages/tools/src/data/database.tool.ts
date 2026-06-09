import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  query: z.string().min(1).max(20_000),
  params: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  maxRows: z.number().int().positive().max(10_000).default(500),
});

const Output = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.unknown())),
  rowCount: z.number(),
});

/**
 * A read-only SQL helper. Concrete drivers (Postgres, SQLite) are
 * injected via the factory; default implementation is a guard that
 * rejects mutating statements.
 */
export interface DatabaseDriverPort {
  query(input: { sql: string; params?: readonly unknown[]; maxRows: number }): Promise<{
    columns: string[];
    rows: unknown[][];
    rowCount: number;
  }>;
}

const READ_ONLY = /^\s*(SELECT|WITH|EXPLAIN)\b/i;

export function makeDatabaseTool(driver: DatabaseDriverPort) {
  return defineTool({
    id: 'data.database.query',
    name: 'Database Query',
    description: 'Executes a read-only SQL query (SELECT/WITH/EXPLAIN) and returns rows.',
    category: 'data',
    inputSchema: Input,
    outputSchema: Output,
    permissions: [],
    async execute(_ctx, input) {
      if (!READ_ONLY.test(input.query)) {
        throw new Error('Only read-only queries are allowed');
      }
      const params = input.params ? [...input.params] : undefined;
      return await driver.query({
        sql: input.query,
        ...(params && { params }),
        maxRows: input.maxRows,
      });
    },
  });
}
