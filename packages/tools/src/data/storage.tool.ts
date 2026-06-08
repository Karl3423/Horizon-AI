import { z } from 'zod';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  operation: z.enum(['signedDownload', 'metadata']),
  fileKey: z.string(),
  asName: z.string().optional(),
});

const Output = z.object({
  url: z.string().nullable(),
  mime: z.string().nullable(),
  sizeBytes: z.number().nullable(),
});

export const StorageTool = defineTool({
  id: 'data.storage',
  name: 'Object Storage',
  description: 'Issues signed download URLs or fetches object metadata.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.read'],
  async execute(ctx, input) {
    if (input.operation === 'metadata') {
      const head = await ctx.storage.headObject(input.fileKey);
      return {
        url: null,
        mime: head?.mime ?? null,
        sizeBytes: head?.sizeBytes ?? null,
      };
    }
    const signed = await ctx.storage.presignDownload({
      key: input.fileKey,
      expiresInSec: 900,
      ...(input.asName && { asAttachmentName: input.asName }),
    });
    return { url: signed.url, mime: null, sizeBytes: null };
  },
});
