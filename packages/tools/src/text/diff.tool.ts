import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type UnifiedDiffOptions, diffStats, unifiedDiff } from './diff-utils.js';

const Input = z
  .object({
    a: z.string().max(20_000_000).optional(),
    b: z.string().max(20_000_000).optional(),
    aPath: z.string().min(1).max(512).optional(),
    bPath: z.string().min(1).max(512).optional(),
    context: z.number().int().min(0).max(100).default(3),
    fromFile: z.string().max(512).optional(),
    toFile: z.string().max(512).optional(),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    diff: z.string(),
    identical: z.boolean(),
    added: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const TextDiffTool = defineTool({
  id: 'text.diff',
  name: 'Unified Text Diff',
  description:
    'Computes a unified diff between two texts. Provide each side inline (`a`/`b`) or as a workspace file (`aPath`/`bPath`). Returns the diff string, whether the inputs are identical, and added/removed/unchanged line counts. Optionally writes the patch to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const aText = input.aPath
      ? (await ctx.workspace.readFile(assertSafeRelPath(input.aPath))).content
      : (input.a ?? '');
    const bText = input.bPath
      ? (await ctx.workspace.readFile(assertSafeRelPath(input.bPath))).content
      : (input.b ?? '');

    const opts: UnifiedDiffOptions = {
      context: input.context,
      fromFile: input.fromFile ?? input.aPath ?? 'a',
      toFile: input.toFile ?? input.bPath ?? 'b',
    };
    const diff = unifiedDiff(aText, bText, opts);
    const stats = diffStats(aText, bText);

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(diff, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return {
      diff,
      identical: diff === '',
      added: stats.added,
      removed: stats.removed,
      unchanged: stats.unchanged,
      outputPath,
      sizeBytes,
    };
  },
});
