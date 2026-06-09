import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';

const Input = z
  .object({
    direction: z.enum(['yaml_to_json', 'json_to_yaml']),
    /** YAML text (for yaml_to_json) — provide this or `sourcePath`. */
    yaml: z.string().max(20_000_000).optional(),
    /** JSON value (for json_to_yaml) — provide this or `sourcePath`. */
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    direction: z.enum(['yaml_to_json', 'json_to_yaml']),
    json: z.unknown().nullable(),
    yaml: z.string().nullable(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataYamlTool = defineTool({
  id: 'data.yaml',
  name: 'YAML ⇄ JSON',
  description:
    'Converts between YAML and JSON. Set `direction` to "yaml_to_json" (returns the parsed `json` value) or "json_to_yaml" (returns the serialized `yaml` text). Reads inline (`yaml`/`data`) or from a workspace `sourcePath`, and optionally writes the converted result to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let sourceText: string | undefined;
    if (input.sourcePath) {
      ({ content: sourceText } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    }

    if (input.direction === 'yaml_to_json') {
      const text = sourceText ?? input.yaml;
      if (text === undefined)
        throw new Error('Provide `yaml` text or `sourcePath` for yaml_to_json.');
      const json = parseYaml(text) as unknown;
      let outputPath: string | null = null;
      let sizeBytes: number | null = null;
      if (input.outputPath) {
        const buf = Buffer.from(JSON.stringify(json, null, 2), 'utf8');
        await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
        outputPath = input.outputPath;
        sizeBytes = buf.byteLength;
      }
      return { direction: input.direction, json, yaml: null, outputPath, sizeBytes };
    }

    const value = sourceText !== undefined ? (JSON.parse(sourceText) as unknown) : input.data;
    if (value === undefined) throw new Error('Provide `data` or `sourcePath` for json_to_yaml.');
    const yaml = stringifyYaml(value);
    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(yaml, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return { direction: input.direction, json: null, yaml, outputPath, sizeBytes };
  },
});
