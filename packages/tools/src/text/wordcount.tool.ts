import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { textStats } from './text-transform-utils.js';

const Input = z
  .object({
    text: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    wordsPerMinute: z.number().int().min(50).max(2000).default(200),
  })
  .strict();

const Output = z
  .object({
    words: z.number().int().nonnegative(),
    characters: z.number().int().nonnegative(),
    charactersNoSpaces: z.number().int().nonnegative(),
    sentences: z.number().int().nonnegative(),
    lines: z.number().int().nonnegative(),
    paragraphs: z.number().int().nonnegative(),
    readingTimeMinutes: z.number().nonnegative(),
    speakingTimeMinutes: z.number().nonnegative(),
  })
  .strict();

export const TextWordCountTool = defineTool({
  id: 'text.wordcount',
  name: 'Text Statistics',
  description:
    'Computes text statistics: word count, character counts (with/without spaces), sentence, line, and paragraph counts, plus estimated reading and speaking time. Reads inline `text` or a workspace `sourcePath`. Tune `wordsPerMinute` for reading-time estimates.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    let text: string;
    if (input.sourcePath) {
      ({ content: text } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    } else if (input.text !== undefined) {
      text = input.text;
    } else {
      throw new Error('Either `text` or `sourcePath` must be provided.');
    }
    return textStats(text, input.wordsPerMinute);
  },
});
