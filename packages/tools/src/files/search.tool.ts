import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { matchesGlob, searchLines } from './search-utils.js';

const Input = z
  .object({
    pattern: z.string().min(1).max(2000),
    glob: z.string().min(1).max(512).optional(),
    regex: z.boolean().default(false),
    maxResults: z.number().int().positive().max(5000).default(200),
    maxFileBytes: z.number().int().positive().max(50_000_000).default(2_000_000),
  })
  .strict();

const Output = z
  .object({
    matches: z.array(
      z.object({
        path: z.string(),
        line: z.number().int().positive(),
        text: z.string(),
      }),
    ),
    filesScanned: z.number().int().nonnegative(),
    truncated: z.boolean(),
  })
  .strict();

const LIKELY_BINARY =
  /\.(png|jpe?g|gif|webp|bmp|ico|pdf|zip|gz|tar|mp3|mp4|wav|mov|avi|flac|ogg|woff2?|ttf|otf|exe|bin|wasm|docx|xlsx|pptx|epub)$/i;

export const FilesSearchTool = defineTool({
  id: 'files.search',
  name: 'Search Files',
  description:
    'Grep-like search across workspace files. Matches a literal substring (default) or a regular expression (`regex: true`) line by line, optionally restricting the file set with a `glob` (e.g. `src/**/*.ts`, `*.md`). Skips likely-binary files. Returns matches with path, 1-based line number and the matching line.',
  category: 'files',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read'],
  async execute(ctx, input) {
    if (input.regex) {
      try {
        new RegExp(input.pattern);
      } catch (err) {
        throw new Error(`Invalid regular expression: ${(err as Error).message}`);
      }
    }

    const entries = await ctx.workspace.listFiles();
    const matches: Array<{ path: string; line: number; text: string }> = [];
    let filesScanned = 0;
    let truncated = false;

    for (const entry of entries) {
      if (entry.isDir) continue;
      if (input.glob && !matchesGlob(entry.path, input.glob)) continue;
      if (LIKELY_BINARY.test(entry.path)) continue;
      if (entry.sizeBytes > input.maxFileBytes) continue;

      const content = await ctx.workspace.readSample(entry.path, input.maxFileBytes);
      filesScanned++;
      const remaining = input.maxResults - matches.length;
      if (remaining <= 0) {
        truncated = true;
        break;
      }
      const lineHits = searchLines(content, input.pattern, input.regex, remaining);
      for (const h of lineHits) matches.push({ path: entry.path, line: h.line, text: h.text });
      if (matches.length >= input.maxResults) {
        truncated = true;
        break;
      }
    }

    return { matches, filesScanned, truncated };
  },
});
