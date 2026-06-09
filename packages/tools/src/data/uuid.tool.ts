import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { generateUuids } from './uuid-utils.js';

const Input = z
  .object({
    version: z.enum(['v4', 'v7']).default('v4'),
    count: z.number().int().min(1).max(1000).default(1),
  })
  .strict();

const Output = z
  .object({
    version: z.enum(['v4', 'v7']),
    count: z.number().int().positive(),
    uuids: z.array(z.string()),
  })
  .strict();

export const DataUuidTool = defineTool({
  id: 'data.uuid',
  name: 'Generate UUIDs',
  description:
    'Generates one or more UUIDs. Use "v4" for random identifiers or "v7" for time-ordered identifiers (RFC 9562; sortable by creation time, ideal for database keys). Returns the list in `uuids`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const uuids = generateUuids(input.version, input.count);
    return { version: input.version, count: uuids.length, uuids };
  },
});
