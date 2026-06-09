import { collectCompletion } from '@horizon/agents';
import type { AIRouter } from '@horizon/ai-router';
import { defineTool } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    text: z.string().min(1).max(100_000),
    targetLanguage: z.string().min(2).max(60),
    sourceLanguage: z.string().min(2).max(60).optional(),
    formality: z.enum(['default', 'formal', 'informal']).default('default'),
    preserveFormatting: z.boolean().default(true),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    translation: z.string(),
    targetLanguage: z.string(),
    outputPath: z.string().nullable(),
  })
  .strict();

const SYSTEM_PROMPT =
  'You are a professional translator. Translate the user text accurately and idiomatically into the requested target language. Preserve meaning, tone, named entities, and any Markdown/code/whitespace formatting. Output ONLY the translation, with no preamble, notes, or quotes.';

/**
 * `text.translate` — translates text into a target language via the AIRouter.
 * Registered only when an AIRouter is available (see register-all.ts).
 */
export function makeTextTranslateTool(aiRouter: AIRouter): Tool {
  return defineTool({
    id: 'text.translate',
    name: 'Translate Text',
    description:
      'Translates text into a target language (e.g. "German", "fr", "Japanese") using the configured LLM. Optionally set `sourceLanguage`, `formality` (formal/informal), and whether to preserve Markdown/code formatting. Can write the translation to a workspace file at `outputPath`.',
    category: 'data',
    inputSchema: Input,
    outputSchema: Output,
    permissions: ['ai.complete', 'fs.write'],
    weight: 2,
    async execute(ctx, raw) {
      const input = raw as z.infer<typeof Input>;
      const instructions = [
        `Target language: ${input.targetLanguage}.`,
        input.sourceLanguage ? `Source language: ${input.sourceLanguage}.` : '',
        input.formality !== 'default' ? `Use ${input.formality} register.` : '',
        input.preserveFormatting ? 'Preserve all formatting exactly.' : '',
      ]
        .filter(Boolean)
        .join(' ');

      ctx.log('system', `Translating to ${input.targetLanguage}…`);
      const stream = aiRouter.complete(
        { policy: 'reasoning' },
        {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `${instructions}\n\n---\n${input.text}` },
          ],
          temperature: 0.2,
          maxTokens: 4000,
        },
      );
      const { text } = await collectCompletion(stream);
      const translation = text.trim();

      let outputPath: string | null = null;
      if (input.outputPath) {
        await ctx.workspace.writeFile(
          assertSafeRelPath(input.outputPath),
          Buffer.from(translation, 'utf8'),
        );
        outputPath = input.outputPath;
      }
      return { translation, targetLanguage: input.targetLanguage, outputPath };
    },
  }) as Tool;
}
