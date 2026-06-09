import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { summarizeExtractive } from './text-utils.js';

const Input = z
  .object({
    text: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    maxSentences: z.number().int().positive().max(50).default(3),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    summary: z.string(),
    sentences: z.array(z.string()),
    totalSentences: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const TextSummarizeTool = defineTool({
  id: 'text.summarize_extractive',
  name: 'Extractive Summary',
  description:
    'Produces a fast, no-LLM extractive summary by selecting the highest-scoring sentences (word-frequency based, stopword-filtered) and returning them in original order. Accepts inline `text` or a workspace `sourcePath`. Good for quick TL;DRs without a model call. Optionally writes the summary to `outputPath`.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const text = input.sourcePath
      ? (await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath))).content
      : (input.text ?? '');
    if (input.sourcePath === undefined && input.text === undefined) {
      throw new Error('Either `text` or `sourcePath` must be provided.');
    }

    const result = summarizeExtractive(text, input.maxSentences);

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(result.summary, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return {
      summary: result.summary,
      sentences: result.sentences,
      totalSentences: result.totalSentences,
      outputPath,
      sizeBytes,
    };
  },
});
