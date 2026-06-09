import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { generateLorem } from './generate-utils.js';

const Input = z
  .object({
    units: z.enum(['words', 'sentences', 'paragraphs']).default('paragraphs'),
    count: z.number().int().min(1).max(1000).default(3),
    seed: z.number().int().optional(),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    text: z.string(),
    charCount: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
  })
  .strict();

export const GenerateLoremTool = defineTool({
  id: 'generate.lorem',
  name: 'Generate Lorem Ipsum',
  description:
    'Generates placeholder lorem-ipsum text by words, sentences, or paragraphs. Pass a `seed` for reproducible output. Optionally writes the text to a workspace file at `outputPath`. Use for mockups, fixtures, and layout testing.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const text = generateLorem({
      units: input.units,
      count: input.count,
      ...(input.seed !== undefined && { seed: input.seed }),
    });
    let outputPath: string | null = null;
    if (input.outputPath) {
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), Buffer.from(text, 'utf8'));
      outputPath = input.outputPath;
    }
    return { text, charCount: text.length, outputPath };
  },
});
