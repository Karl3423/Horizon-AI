import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import bwipjs from 'bwip-js/node';
import { z } from 'zod';

const BCID = [
  'code128',
  'code39',
  'ean13',
  'ean8',
  'upca',
  'upce',
  'interleaved2of5',
  'itf14',
  'isbn',
  'datamatrix',
  'pdf417',
  'azteccode',
] as const;

const Input = z
  .object({
    text: z.string().min(1).max(2000),
    bcid: z.enum(BCID).default('code128'),
    outputPath: z.string().min(1).max(512).default('barcode.png'),
    format: z.enum(['png', 'svg']).default('png'),
    scale: z.number().int().min(1).max(10).default(3),
    height: z.number().int().min(2).max(200).default(12),
    includetext: z.boolean().default(true),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    bcid: z.enum(BCID),
    format: z.enum(['png', 'svg']),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const GenerateBarcodeTool = defineTool({
  id: 'generate.barcode',
  name: 'Generate Barcode',
  description:
    'Generates a 1D/2D barcode (Code128, Code39, EAN-13/8, UPC-A/E, ITF-14, ISBN, DataMatrix, PDF417, Aztec) from text as a PNG or SVG file in the workspace, using the pure-JS bwip-js renderer. Configure module `scale`, bar `height`, and whether to print the human-readable text. Returns the saved `outputPath`.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const opts = {
      bcid: input.bcid,
      text: input.text,
      scale: input.scale,
      height: input.height,
      includetext: input.includetext,
      textxalign: 'center' as const,
    };
    let buf: Buffer;
    if (input.format === 'svg') {
      buf = Buffer.from(bwipjs.toSVG(opts), 'utf8');
    } else {
      buf = await bwipjs.toBuffer(opts);
    }
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      bcid: input.bcid,
      format: input.format,
      sizeBytes: buf.byteLength,
    };
  },
});
