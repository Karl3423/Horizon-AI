import { defineTool } from '@horizon/tool-framework';
import { DecompressionGuard } from '@horizon/tool-framework';
import unzipper from 'unzipper';
import { z } from 'zod';

const Input = z
  .object({
    archiveContentBase64: z.string(),
    maxEntries: z.number().int().positive().max(2000).default(500),
    maxBytesPerEntry: z.number().int().positive().max(50_000_000).default(5_000_000),
    maxTotalBytes: z.number().int().positive().max(2_000_000_000).default(200_000_000),
    maxRatio: z.number().positive().max(10_000).default(200),
  })
  .strict();

const Output = z.object({
  entries: z.array(
    z.object({
      path: z.string(),
      sizeBytes: z.number(),
      contentBase64: z.string().nullable(),
      isDir: z.boolean(),
    }),
  ),
  truncated: z.boolean(),
});

export const UnzipTool = defineTool({
  id: 'file.unzip',
  name: 'Unzip Archive',
  description: 'Extracts entries from a ZIP archive (returns base64-encoded content).',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['storage.read'],
  async execute(_ctx, input) {
    const buf = Buffer.from(input.archiveContentBase64, 'base64');
    const dir = await unzipper.Open.buffer(buf);
    const guard = new DecompressionGuard(
      {
        maxEntries: input.maxEntries,
        maxTotalBytes: input.maxTotalBytes,
        maxRatio: input.maxRatio,
      },
      buf.length,
    );
    const entries: Array<{
      path: string;
      sizeBytes: number;
      contentBase64: string | null;
      isDir: boolean;
    }> = [];
    let truncated = false;
    for (let i = 0; i < dir.files.length; i++) {
      if (i >= input.maxEntries) {
        truncated = true;
        break;
      }
      const f = dir.files[i];
      if (!f) continue;
      if (f.type === 'Directory') {
        entries.push({ path: f.path, sizeBytes: 0, contentBase64: null, isDir: true });
        continue;
      }
      const content = await f.buffer();
      guard.addEntry(content.length, f.path);
      const clipped = content.subarray(0, input.maxBytesPerEntry);
      entries.push({
        path: f.path,
        sizeBytes: content.length,
        contentBase64: clipped.toString('base64'),
        isDir: false,
      });
    }
    return { entries, truncated };
  },
});
