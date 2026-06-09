import { PassThrough } from 'node:stream';
import { defineTool } from '@horizon/tool-framework';
import archiver from 'archiver';
import { z } from 'zod';

const Input = z.object({
  fileName: z.string().default('archive.zip'),
  entries: z
    .array(
      z.object({
        path: z.string().min(1).max(500),
        contentBase64: z.string(),
      }),
    )
    .min(1)
    .max(1000),
});

const Output = z.object({ fileId: z.string(), sizeBytes: z.number(), sha256: z.string() });

export const ZipTool = defineTool({
  id: 'file.zip',
  name: 'Create ZIP Archive',
  description: 'Packages files into a single ZIP archive.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.write'],
  async execute(ctx, input) {
    const out = new PassThrough();
    const chunks: Buffer[] = [];
    out.on('data', (c: Buffer) => chunks.push(c));
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(out);
    for (const e of input.entries) {
      archive.append(Buffer.from(e.contentBase64, 'base64'), { name: e.path });
    }
    await archive.finalize();
    await new Promise<void>((resolve) => out.on('end', resolve));
    const body = Buffer.concat(chunks);
    const reg = await ctx.registerOutputFile({
      name: input.fileName,
      mime: 'application/zip',
      body,
    });
    return { fileId: reg.fileId, sizeBytes: reg.sizeBytes, sha256: reg.sha256 };
  },
});
