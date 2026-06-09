import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  fileId: z.string(),
  encoding: z.enum(['utf8', 'base64', 'binary-info']).default('utf8'),
  maxBytes: z.number().int().positive().max(50_000_000).default(2_000_000),
});

const Output = z.object({
  fileId: z.string(),
  mime: z.string(),
  sizeBytes: z.number(),
  truncated: z.boolean(),
  content: z.string().nullable(),
});

export const FileReaderTool = defineTool({
  id: 'file.read',
  name: 'Read File',
  description: 'Reads a stored file as text or returns binary metadata.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.read'],
  async execute(ctx, input) {
    const obj = await ctx.storage.getObject(`uploads/${ctx.userId}/${input.fileId}/file`);
    // Note: in production we resolve storageKey via the file repo;
    // here we use a default key pattern. The agent worker can override.
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of obj.body) {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      total += buf.length;
      if (total <= input.maxBytes) chunks.push(buf);
    }
    const buf = Buffer.concat(chunks);
    const truncated = total > input.maxBytes;
    if (input.encoding === 'binary-info') {
      return { fileId: input.fileId, mime: obj.mime, sizeBytes: total, truncated, content: null };
    }
    return {
      fileId: input.fileId,
      mime: obj.mime,
      sizeBytes: total,
      truncated,
      content: input.encoding === 'utf8' ? buf.toString('utf8') : buf.toString('base64'),
    };
  },
});
