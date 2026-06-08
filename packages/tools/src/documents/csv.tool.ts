import { z } from 'zod';
import { stringify } from 'csv-stringify/sync';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  outputPath: z.string().min(1).max(512).default('data.csv'),
  headers: z.array(z.string()).optional(),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).min(1),
  delimiter: z.string().default(','),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export const CreateCsvTool = defineTool({
  id: 'document.csv.create',
  name: 'Create CSV',
  description: 'Creates a CSV file from tabular data and saves it into the workspace.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const data = input.headers ? [input.headers, ...input.rows] : input.rows;
    const out = stringify(data, { delimiter: input.delimiter });
    const buf = Buffer.from(out, 'utf8');
    await ctx.workspace.writeFile(input.outputPath, buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
