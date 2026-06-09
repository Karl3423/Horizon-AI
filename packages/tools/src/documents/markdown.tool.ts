import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  outputPath: z.string().min(1).max(512).default('document.md'),
  content: z.string().min(1).max(2_000_000),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export const CreateMarkdownTool = defineTool({
  id: 'document.markdown.create',
  name: 'Create Markdown File',
  description:
    'Writes a Markdown document to the workspace. For long-form professional reports prefer `writer.report` instead — this tool is for ad-hoc notes or already-prepared Markdown content.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const buf = Buffer.from(input.content, 'utf8');
    await ctx.workspace.writeFile(input.outputPath, buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
