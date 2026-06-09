import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { extractMatches } from './text-utils.js';

const Input = z
  .object({
    text: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    pattern: z.string().min(1).max(5000),
    flags: z
      .string()
      .max(8)
      .regex(/^[gimsuy]*$/, 'invalid regex flags')
      .default(''),
    limit: z.number().int().positive().max(100_000).default(1000),
    captureGroup: z.number().int().nonnegative().max(50).optional(),
  })
  .strict();

const Output = z
  .object({
    count: z.number().int().nonnegative(),
    matches: z.array(
      z.object({
        match: z.string(),
        index: z.number().int().nonnegative(),
        groups: z.array(z.string()),
        named: z.record(z.string(), z.string()),
      }),
    ),
    values: z.array(z.string()),
  })
  .strict();

export const TextRegexExtractTool = defineTool({
  id: 'text.regex_extract',
  name: 'Regex Extract',
  description:
    'Extracts all matches of a regular expression from a text (inline `text` or workspace `sourcePath`). Returns each full match with its index, positional capture groups, and named groups. Use `captureGroup` to also collect a specific group (0 = full match) into the flat `values` list. The `g` flag is implied.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    const text = input.sourcePath
      ? (await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath))).content
      : (input.text ?? '');
    if (input.sourcePath === undefined && input.text === undefined) {
      throw new Error('Either `text` or `sourcePath` must be provided.');
    }

    const matches = extractMatches(text, input.pattern, input.flags, input.limit);
    const g = input.captureGroup;
    const values =
      g === undefined
        ? matches.map((m) => m.match)
        : matches.map((m) => (g === 0 ? m.match : (m.groups[g - 1] ?? '')));

    return { count: matches.length, matches, values };
  },
});
