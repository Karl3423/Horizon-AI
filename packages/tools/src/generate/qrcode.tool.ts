import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import QRCode from 'qrcode';
import { z } from 'zod';

const HexColor = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'must be a #RRGGBB or #RRGGBBAA hex color');

const Input = z
  .object({
    text: z.string().min(1).max(4296),
    outputPath: z.string().min(1).max(512).default('qrcode.png'),
    format: z.enum(['png', 'svg']).default('png'),
    errorCorrectionLevel: z.enum(['L', 'M', 'Q', 'H']).default('M'),
    margin: z.number().int().min(0).max(20).default(4),
    width: z.number().int().min(64).max(2048).default(512),
    darkColor: HexColor.default('#000000ff'),
    lightColor: HexColor.default('#ffffffff'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    format: z.enum(['png', 'svg']),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const GenerateQrCodeTool = defineTool({
  id: 'generate.qrcode',
  name: 'Generate QR Code',
  description:
    'Generates a QR code from text (URL, Wi-Fi config, vCard, plain text) as a PNG or SVG file in the workspace. Configure error-correction level (L/M/Q/H), quiet-zone margin, pixel width (PNG), and dark/light colors. Returns the saved `outputPath`.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const color = { dark: input.darkColor, light: input.lightColor };
    let buf: Buffer;
    if (input.format === 'svg') {
      const svg = await QRCode.toString(input.text, {
        type: 'svg',
        errorCorrectionLevel: input.errorCorrectionLevel,
        margin: input.margin,
        width: input.width,
        color,
      });
      buf = Buffer.from(svg, 'utf8');
    } else {
      buf = await QRCode.toBuffer(input.text, {
        type: 'png',
        errorCorrectionLevel: input.errorCorrectionLevel,
        margin: input.margin,
        width: input.width,
        color,
      });
    }
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return { outputPath: input.outputPath, format: input.format, sizeBytes: buf.byteLength };
  },
});
