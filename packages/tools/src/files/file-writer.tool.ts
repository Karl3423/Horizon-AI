import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileName: z.string().min(1).max(255),
  mime: z.string().default('text/plain'),
  content: z.string(),
  encoding: z.enum(['utf8', 'base64']).default('utf8'),
});

const Output = z.object({ fileId: z.string(), sizeBytes: z.number(), sha256: z.string() });

export const FileWriterTool = defineTool({
  id: 'file.write',
  name: 'Write File',
  description: 'Writes content into a new file accessible to the user.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.write'],
  async execute(ctx, input) {
    const buf =
      input.encoding === 'utf8'
        ? Buffer.from(input.content, 'utf8')
        : Buffer.from(input.content, 'base64');
    const reg = await ctx.registerOutputFile({
      name: input.fileName,
      mime: input.mime,
      body: buf,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
