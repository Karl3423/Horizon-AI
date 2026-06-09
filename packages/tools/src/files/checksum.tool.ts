import { createHash } from 'node:crypto';
import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    algorithms: z
      .array(z.enum(['sha256', 'sha1', 'md5', 'sha512']))
      .min(1)
      .max(4)
      .default(['sha256']),
  })
  .strict();

const Output = z
  .object({
    sourcePath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    hashes: z.record(z.string(), z.string()),
  })
  .strict();

export const FilesChecksumTool = defineTool({
  id: 'files.checksum',
  name: 'File Checksum',
  description:
    'Computes one or more cryptographic checksums (sha256/sha1/md5/sha512) of a workspace file. Returns the hex digests keyed by algorithm plus the file size. Use to verify integrity or detect duplicates.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.sourcePath)));
    const hashes: Record<string, string> = {};
    for (const algo of input.algorithms) {
      hashes[algo] = createHash(algo).update(bytes).digest('hex');
    }
    return { sourcePath: input.sourcePath, sizeBytes: bytes.byteLength, hashes };
  },
});
