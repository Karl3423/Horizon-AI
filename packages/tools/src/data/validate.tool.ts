import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import Ajv, { type ErrorObject } from 'ajv';
import { z } from 'zod';

const Input = z
  .object({
    schema: z.record(z.string(), z.unknown()),
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    maxErrors: z.number().int().positive().max(1000).default(100),
  })
  .strict();

const Output = z
  .object({
    valid: z.boolean(),
    errors: z.array(
      z.object({
        path: z.string(),
        message: z.string(),
        keyword: z.string(),
      }),
    ),
  })
  .strict();

function formatError(e: ErrorObject): { path: string; message: string; keyword: string } {
  return {
    path: e.instancePath || '/',
    message: e.message ?? 'invalid',
    keyword: e.keyword,
  };
}

export const DataValidateTool = defineTool({
  id: 'data.validate',
  name: 'Validate JSON Schema',
  description:
    'Validates a JSON value against a provided JSON Schema (draft-07/2020 via Ajv). Reads the value inline (`data`) or from a workspace JSON file (`sourcePath`). Returns `valid` plus a list of validation errors.',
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

    const ajv = new Ajv({ allErrors: true, strict: false });
    let validate: ReturnType<typeof ajv.compile>;
    try {
      validate = ajv.compile(input.schema as object);
    } catch (err) {
      throw new Error(`Invalid JSON schema: ${(err as Error).message}`);
    }
    const valid = validate(data) as boolean;
    const errors = (validate.errors ?? []).slice(0, input.maxErrors).map(formatError);
    return { valid, errors };
  },
});
