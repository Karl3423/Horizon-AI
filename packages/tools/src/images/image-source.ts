import { assertSafeRelPath } from '@horizon/tool-framework';
import type { ToolContext } from '@horizon/tool-framework';

/**
 * Load source image bytes from a workspace path (preferred) or base64.
 * Shared by the sharp-based image editing tools.
 */
export async function loadImageBytes(
  ctx: ToolContext,
  input: { sourcePath?: string; fileBase64?: string },
): Promise<Buffer> {
  if (input.sourcePath) {
    const fs = await import('node:fs/promises');
    return fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.sourcePath)));
  }
  if (input.fileBase64) return Buffer.from(input.fileBase64, 'base64');
  throw new Error('Either `sourcePath` or `fileBase64` must be provided.');
}
