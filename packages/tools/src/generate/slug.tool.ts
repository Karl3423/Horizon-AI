import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { slugify } from './generate-utils.js';

const Input = z
  .object({
    text: z.string().min(1).max(10_000),
    separator: z.string().max(4).default('-'),
    lowercase: z.boolean().default(true),
    maxLength: z.number().int().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    slug: z.string(),
  })
  .strict();

export const GenerateSlugTool = defineTool({
  id: 'generate.slug',
  name: 'Generate Slug',
  description:
    'Converts arbitrary text into a clean URL/file-safe slug: transliterates diacritics (é→e, ü→u, ß→ss), strips punctuation, and joins words with a separator (default "-"). Optionally lowercases and truncates to `maxLength`. Use for URLs, filenames, and anchor ids.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const slug = slugify(input.text, {
      separator: input.separator,
      lowercase: input.lowercase,
      ...(input.maxLength !== undefined && { maxLength: input.maxLength }),
    });
    return { slug };
  },
});
