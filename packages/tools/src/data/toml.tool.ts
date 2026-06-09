import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { z } from 'zod';

const Input = z
  .object({
    direction: z.enum(['toml_to_json', 'json_to_toml']).default('toml_to_json'),
    toml: z.string().max(20_000_000).optional(),
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    direction: z.enum(['toml_to_json', 'json_to_toml']),
    json: z.unknown().nullable(),
    toml: z.string().nullable(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataTomlTool = defineTool({
  id: 'data.toml',
  name: 'TOML ⇄ JSON',
  description:
    'Converts between TOML and JSON (TOML 1.0). Set `direction` to "toml_to_json" (returns the parsed `json` value) or "json_to_toml" (returns serialized `toml`). Reads inline (`toml`/`data`) or from a workspace `sourcePath`, and optionally writes to `outputPath`. Handy for reading config files like pyproject.toml or Cargo.toml.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let sourceText: string | undefined;
    if (input.sourcePath) {
      ({ content: sourceText } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    }

    if (input.direction === 'toml_to_json') {
      const text = sourceText ?? input.toml;
      if (text === undefined)
        throw new Error('Provide `toml` text or `sourcePath` for toml_to_json.');
      const json = parseToml(text) as unknown;
      let outputPath: string | null = null;
      let sizeBytes: number | null = null;
      if (input.outputPath) {
        const buf = Buffer.from(JSON.stringify(json, null, 2), 'utf8');
        await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
        outputPath = input.outputPath;
        sizeBytes = buf.byteLength;
      }
      return { direction: input.direction, json, toml: null, outputPath, sizeBytes };
    }

    const value = sourceText !== undefined ? (JSON.parse(sourceText) as unknown) : input.data;
    if (value === undefined || value === null || typeof value !== 'object') {
      throw new Error(
        'json_to_toml requires a JSON object value (provide `data` or `sourcePath`).',
      );
    }
    const toml = stringifyToml(value as Record<string, unknown>);
    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(toml, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return { direction: input.direction, json: null, toml, outputPath, sizeBytes };
  },
});
