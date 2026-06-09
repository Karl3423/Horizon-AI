import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type JsonArrayTransform, getPath, transformArray } from './json-utils.js';

const Filter = z
  .object({
    field: z.string().min(1),
    op: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'exists']),
    value: z.unknown().optional(),
  })
  .strict();

const Input = z
  .object({
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    path: z.string().max(512).default('$'),
    where: z.array(Filter).max(50).optional(),
    sortBy: z.string().min(1).optional(),
    sortDir: z.enum(['asc', 'desc']).default('asc'),
    pick: z.array(z.string().min(1)).max(100).optional(),
    limit: z.number().int().positive().max(1_000_000).optional(),
    outputPath: z.string().min(1).max(512).optional(),
    pretty: z.boolean().default(true),
  })
  .strict();

const Output = z
  .object({
    result: z.unknown(),
    count: z.number().int().nonnegative().nullable(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const JsonQueryTool = defineTool({
  id: 'data.json.query',
  name: 'JSON Query / Transform',
  description:
    'Extracts a value from a JSON document using a path (`items[0].name`, `users.*.email`) and optionally filters/sorts/picks/limits the resulting array. Reads inline `data` or a workspace `sourcePath`. If `outputPath` is set the result is also written to the workspace.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let root: unknown;
    if (input.sourcePath) {
      const { content } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath));
      root = JSON.parse(content);
    } else if (input.data !== undefined) {
      root = input.data;
    } else {
      throw new Error('Either `data` or `sourcePath` must be provided.');
    }

    const selected = getPath(root, input.path);
    const transform: JsonArrayTransform = {
      ...(input.where && { where: input.where }),
      ...(input.sortBy && { sortBy: input.sortBy }),
      sortDir: input.sortDir,
      ...(input.pick && { pick: input.pick }),
      ...(input.limit !== undefined && { limit: input.limit }),
    };
    const result = transformArray(selected, transform);
    const count = Array.isArray(result) ? result.length : null;

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const content = input.pretty ? JSON.stringify(result, null, 2) : JSON.stringify(result);
      const buf = Buffer.from(content, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return { result, count, outputPath, sizeBytes };
  },
});
