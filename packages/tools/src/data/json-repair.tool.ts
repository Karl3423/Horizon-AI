import { defineTool } from '@horizon/tool-framework';
import { jsonrepair } from 'jsonrepair';
import { z } from 'zod';

const Input = z
  .object({
    input: z.string().max(20_000_000),
  })
  .strict();

const Output = z
  .object({
    json: z.unknown(),
    repaired: z.boolean(),
  })
  .strict();

export const DataJsonRepairTool = defineTool({
  id: 'data.json.repair',
  name: 'Repair JSON',
  description:
    'Repairs broken or near-JSON text (e.g. raw LLM output) into valid JSON and returns the parsed value. Fixes missing quotes/commas, trailing commas, single quotes, comments, code fences, Python literals (None/True/False) and more. `repaired` is false when the input already parsed as strict JSON, true when repair was needed.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    try {
      return { json: JSON.parse(input.input), repaired: false };
    } catch {
      // fall through to repair
    }
    let fixed: string;
    try {
      fixed = jsonrepair(input.input);
    } catch (err) {
      throw new Error(`Unable to repair JSON: ${(err as Error).message}`);
    }
    return { json: JSON.parse(fixed), repaired: true };
  },
});
