import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { z } from 'zod';

const Input = z
  .object({
    direction: z.enum(['xml_to_json', 'json_to_xml']),
    xml: z.string().max(20_000_000).optional(),
    data: z.unknown().optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    outputPath: z.string().min(1).max(512).optional(),
    /** Prefix used to represent XML attributes as object keys (default "@_"). */
    attributePrefix: z.string().max(8).default('@_'),
  })
  .strict();

const Output = z
  .object({
    direction: z.enum(['xml_to_json', 'json_to_xml']),
    json: z.unknown().nullable(),
    xml: z.string().nullable(),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const DataXmlTool = defineTool({
  id: 'data.xml',
  name: 'XML ⇄ JSON',
  description:
    'Converts between XML and JSON. Set `direction` to "xml_to_json" (returns the parsed `json` object; attributes are kept under the `attributePrefix` key, default "@_") or "json_to_xml" (returns serialized `xml`). Reads inline (`xml`/`data`) or from a workspace `sourcePath`, and optionally writes to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let sourceText: string | undefined;
    if (input.sourcePath) {
      ({ content: sourceText } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
    }

    if (input.direction === 'xml_to_json') {
      const text = sourceText ?? input.xml;
      if (text === undefined)
        throw new Error('Provide `xml` text or `sourcePath` for xml_to_json.');
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: input.attributePrefix,
      });
      const json = parser.parse(text) as unknown;
      let outputPath: string | null = null;
      let sizeBytes: number | null = null;
      if (input.outputPath) {
        const buf = Buffer.from(JSON.stringify(json, null, 2), 'utf8');
        await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
        outputPath = input.outputPath;
        sizeBytes = buf.byteLength;
      }
      return { direction: input.direction, json, xml: null, outputPath, sizeBytes };
    }

    const value = sourceText !== undefined ? (JSON.parse(sourceText) as unknown) : input.data;
    if (value === undefined) throw new Error('Provide `data` or `sourcePath` for json_to_xml.');
    const builder = new XMLBuilder({
      ignoreAttributes: false,
      attributeNamePrefix: input.attributePrefix,
      format: true,
    });
    const xml = String(builder.build(value));
    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(xml, 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }
    return { direction: input.direction, json: null, xml, outputPath, sizeBytes };
  },
});
