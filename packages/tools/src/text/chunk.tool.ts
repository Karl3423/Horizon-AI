import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import {
  type Chunk,
  type Tokenizer,
  chunkByChar,
  chunkByMarkdown,
  chunkByToken,
} from './chunk-utils.js';

const Input = z
  .object({
    text: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    chunkSize: z.number().int().positive().max(1_000_000).default(1000),
    overlap: z.number().int().nonnegative().max(1_000_000).default(100),
    strategy: z.enum(['char', 'token', 'markdown']).default('char'),
  })
  .strict()
  .refine((v) => v.text !== undefined || v.sourcePath !== undefined, {
    message: 'Provide either `text` or `sourcePath`.',
  });

const Output = z
  .object({
    chunks: z.array(
      z.object({
        index: z.number().int().nonnegative(),
        text: z.string(),
        start: z.number().int().nonnegative(),
        end: z.number().int().nonnegative(),
      }),
    ),
    count: z.number().int().nonnegative(),
    strategy: z.enum(['char', 'token', 'markdown']),
  })
  .strict();

export const TextChunkTool = defineTool({
  id: 'text.chunk',
  name: 'Chunk Text',
  description:
    'Splits text into overlapping chunks for RAG / embedding pipelines. Input text inline (`text`) or from a workspace file (`sourcePath`). Strategies: `char` (fixed character windows), `token` (windows sized in GPT tokens via gpt-tokenizer), and `markdown` (respects block boundaries, never exceeding the budget). `chunkSize` and `overlap` are measured in the strategy unit (chars or tokens). Each chunk reports its character `start`/`end` offsets in the source.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    if (input.overlap >= input.chunkSize) {
      throw new Error('`overlap` must be smaller than `chunkSize`.');
    }
    let text = input.text;
    if (text === undefined && input.sourcePath) {
      ({ content: text } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    }
    if (text === undefined) throw new Error('Provide either `text` or `sourcePath`.');

    let chunks: Chunk[];
    if (input.strategy === 'char') {
      chunks = chunkByChar(text, input.chunkSize, input.overlap);
    } else if (input.strategy === 'markdown') {
      chunks = chunkByMarkdown(text, input.chunkSize, input.overlap);
    } else {
      const gpt = await import('gpt-tokenizer');
      const tokenizer: Tokenizer = { encode: gpt.encode, decode: gpt.decode };
      chunks = chunkByToken(text, input.chunkSize, input.overlap, tokenizer);
    }

    return { chunks, count: chunks.length, strategy: input.strategy };
  },
});
