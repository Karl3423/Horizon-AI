import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { hexdump, isProbablyText, sniffFileType } from './inspect-utils.js';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    hexBytes: z.number().int().min(0).max(4096).default(256),
  })
  .strict();

const Output = z
  .object({
    sourcePath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    mime: z.string(),
    ext: z.string(),
    kind: z.string(),
    isProbablyText: z.boolean(),
    hexdump: z.string(),
  })
  .strict();

export const FilesInspectTool = defineTool({
  id: 'files.inspect',
  name: 'Inspect File',
  description:
    'Inspects a workspace file: detects its type from magic bytes (mime/ext/kind), reports size, flags whether it is probably text, and renders a hexdump of the first `hexBytes` bytes. Use to identify unknown files or peek at binary headers.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const full = ctx.workspace.resolve(assertSafeRelPath(input.sourcePath));
    const stat = await fs.stat(full);
    // Read only the head we need for sniffing + hexdump.
    const headLen = Math.max(64, input.hexBytes);
    const fh = await fs.open(full, 'r');
    let head: Buffer;
    try {
      const buf = Buffer.alloc(Math.min(headLen, Number(stat.size)));
      const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
      head = buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }

    const type = sniffFileType(head);
    return {
      sourcePath: input.sourcePath,
      sizeBytes: Number(stat.size),
      mime: type.mime,
      ext: type.ext,
      kind: type.kind,
      isProbablyText: isProbablyText(head),
      hexdump: hexdump(head, input.hexBytes),
    };
  },
});
