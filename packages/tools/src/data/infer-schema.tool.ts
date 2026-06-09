import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { inferJsonSchema, jsonSchemaToZod } from './infer-schema-utils.js';

const Input = z
  .object({
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    emit: z.enum(['jsonschema', 'zod']).default('jsonschema'),
  })
  .strict();

const Output = z
  .object({
    emit: z.enum(['jsonschema', 'zod']),
    schema: z.union([z.record(z.string(), z.unknown()), z.string()]),
  })
  .strict();

export const DataInferSchemaTool = defineTool({
  id: 'data.infer_schema',
  name: 'Infer Schema',
  description:
    'Infers a JSON Schema (draft-07 style) from a sample JSON value, merging across array elements so object shapes are unified and only consistently-present keys are required. Provide the value inline (`data`) or from a workspace JSON file (`sourcePath`). Set `emit: "zod"` to return a ready-to-paste Zod schema source snippet instead of a JSON Schema object.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    let data: unknown;
    if (input.sourcePath) {
      const { content } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath));
      data = JSON.parse(content);
    } else if (input.data !== undefined) {
      data = input.data;
    } else {
      throw new Error('Either `data` or `sourcePath` must be provided.');
    }

    const jsonSchema = inferJsonSchema(data);
    if (input.emit === 'zod') {
      return { emit: 'zod' as const, schema: jsonSchemaToZod(jsonSchema) };
    }
    return {
      emit: 'jsonschema' as const,
      schema: { $schema: 'http://json-schema.org/draft-07/schema#', ...jsonSchema } as Record<
        string,
        unknown
      >,
    };
  },
});
