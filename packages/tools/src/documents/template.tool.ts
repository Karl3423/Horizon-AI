import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z
  .object({
    template: z.string().max(2_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    outputPath: z.string().min(1).max(512).default('rendered.txt'),
    data: z.record(z.string(), z.unknown()).default({}),
    onMissing: z.enum(['keep', 'empty', 'error']).default('keep'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
    replaced: z.number().int().nonnegative(),
    missing: z.array(z.string()),
  })
  .strict();

const PLACEHOLDER = /\{\{\s*([\w.$-]+)\s*\}\}/g;

function lookup(data: Record<string, unknown>, key: string): unknown {
  if (key in data) return data[key];
  let cur: unknown = data;
  for (const part of key.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function toScalar(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export interface RenderTemplateResult {
  readonly text: string;
  readonly replaced: number;
  readonly missing: string[];
}

/**
 * Substitute `{{placeholder}}` tokens in `template` from `data`. Supports
 * dot-notation for nested lookups. `onMissing` controls unresolved tokens.
 */
export function renderTemplate(
  template: string,
  data: Record<string, unknown>,
  onMissing: 'keep' | 'empty' | 'error' = 'keep',
): RenderTemplateResult {
  const missing: string[] = [];
  let replaced = 0;
  const text = template.replace(PLACEHOLDER, (match, key: string) => {
    const value = lookup(data, key);
    if (value === undefined) {
      if (!missing.includes(key)) missing.push(key);
      if (onMissing === 'error') throw new Error(`Missing template variable: ${key}`);
      return onMissing === 'empty' ? '' : match;
    }
    replaced += 1;
    return toScalar(value);
  });
  return { text, replaced, missing };
}

export const TemplateRenderTool = defineTool({
  id: 'document.template.render',
  name: 'Template / Mail Merge',
  description:
    'Fills a text or Markdown template by replacing `{{placeholder}}` tokens with values from a `data` object (dot-notation supported, e.g. `{{user.name}}`), then writes the result to the workspace. Provide the template inline via `template` or read it from the workspace via `sourcePath`. Use `onMissing` to keep, blank out, or error on unresolved placeholders.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let template: string;
    if (input.sourcePath) {
      ({ content: template } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    } else if (input.template !== undefined) {
      template = input.template;
    } else {
      throw new Error('Either `template` or `sourcePath` must be provided.');
    }

    const result = renderTemplate(template, input.data, input.onMissing);
    const buf = Buffer.from(result.text, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      sizeBytes: buf.byteLength,
      replaced: result.replaced,
      missing: result.missing,
    };
  },
});
