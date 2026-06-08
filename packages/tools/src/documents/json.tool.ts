import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  outputPath: z.string().min(1).max(512).default('data.json'),
  data: z.unknown(),
  pretty: z.boolean().default(true),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export const CreateJsonTool = defineTool({
  id: 'document.json.create',
  name: 'Create JSON File',
  description: 'Writes structured data as a JSON file into the workspace.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const content = input.pretty ? JSON.stringify(input.data, null, 2) : JSON.stringify(input.data);
    const buf = Buffer.from(content, 'utf8');
    await ctx.workspace.writeFile(input.outputPath, buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
