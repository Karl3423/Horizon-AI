import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';
import { WriterAgent, type DocumentKind } from '@horizon/agents';
import type { AIRouter } from '@horizon/ai-router';

const InputSchema = z.object({
  kind: z
    .enum(['report', 'analysis', 'plan', 'document', 'summary'])
    .default('report'),
  topic: z.string().min(3).max(2000),
  outputPath: z.string().min(1).max(512).default('report.md'),
  outline: z.array(z.string().min(2).max(300)).max(20).optional(),
  sources: z
    .array(
      z.object({
        title: z.string().optional(),
        url: z.string().optional(),
        excerpt: z.string().optional(),
      }),
    )
    .max(20)
    .optional(),
  minWords: z.number().int().min(100).max(8000).optional(),
  maxWords: z.number().int().min(200).max(20000).optional(),
  language: z.string().optional(),
  extraInstructions: z.string().max(4000).optional(),
});

const OutputSchema = z.object({
  outputPath: z.string(),
  wordCount: z.number().int().nonnegative(),
  sizeBytes: z.number().int().nonnegative(),
});

/**
 * `writer.report` — produces a long-form professional markdown document
 * via the WriterAgent and writes it to the task workspace at `outputPath`.
 * This is the canonical tool for any goal that asks for a report,
 * analysis, plan, business case, summary, or similar deliverable.
 */
export function makeWriterReportTool(aiRouter: AIRouter): Tool {
  const agent = new WriterAgent(aiRouter);
  return defineTool({
    id: 'writer.report',
    name: 'Write Report',
    description:
      'Generate a professional, fully structured markdown document (Introduction, Main Content, Technical Details, Analysis, Conclusion) of 800–2000 words and save it to the workspace. Use for ALL goals that ask for a report, analysis, plan, business plan, technical document or summary. Provide topic plus optional outline and sources.',
    category: 'documents',
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    permissions: ['fs.write', 'ai.complete'],
    requiresSandbox: false,
    weight: 4,
    async execute(ctx, raw) {
      const input = raw as z.infer<typeof InputSchema>;
      ctx.log('system', `Writing ${input.kind} on "${input.topic}"…`);
      const result = await agent.write({
        kind: input.kind as DocumentKind,
        topic: input.topic,
        ...(input.outline && { outline: input.outline }),
        ...(input.sources && { sources: input.sources }),
        ...(input.minWords && { minWords: input.minWords }),
        ...(input.maxWords && { maxWords: input.maxWords }),
        ...(input.language && { language: input.language }),
        ...(input.extraInstructions && { extraInstructions: input.extraInstructions }),
      });
      await ctx.workspace.writeFile(input.outputPath, result.markdown);
      ctx.log('system', `✓ wrote ${result.wordCount} words to ${input.outputPath}`);
      return {
        outputPath: input.outputPath,
        wordCount: result.wordCount,
        sizeBytes: Buffer.byteLength(result.markdown, 'utf8'),
      };
    },
  }) as Tool;
}
