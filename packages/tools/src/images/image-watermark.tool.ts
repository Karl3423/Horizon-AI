import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { loadImageBytes } from './image-source.js';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512).optional(),
    fileBase64: z.string().max(50_000_000).optional(),
    text: z.string().min(1).max(200),
    gravity: z
      .enum([
        'northwest',
        'north',
        'northeast',
        'west',
        'center',
        'east',
        'southwest',
        'south',
        'southeast',
      ])
      .default('southeast'),
    fontSize: z.number().int().min(8).max(512).default(36),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{3,8}$/)
      .default('#ffffff'),
    opacity: z.number().min(0).max(1).default(0.6),
    outputPath: z.string().min(1).max(512).default('watermarked.png'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textPlacement(
  gravity: string,
  w: number,
  h: number,
  pad: number,
  fontSize: number,
): { x: number; y: number; anchor: 'start' | 'middle' | 'end' } {
  const left = gravity.includes('west');
  const right = gravity.includes('east');
  const top = gravity.includes('north');
  const bottom = gravity.includes('south');
  const x = left ? pad : right ? w - pad : w / 2;
  const anchor: 'start' | 'middle' | 'end' = left ? 'start' : right ? 'end' : 'middle';
  const y = top ? pad + fontSize : bottom ? h - pad : h / 2 + fontSize / 3;
  return { x, y, anchor };
}

export const ImageWatermarkTool = defineTool({
  id: 'image.watermark',
  name: 'Watermark Image',
  description:
    'Overlays semi-transparent text onto an image at the chosen corner/center (`gravity`) using sharp. Useful for branding or copyright marks.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const buf = await loadImageBytes(ctx, input);
    const meta = await sharp(buf, { failOnError: false }).metadata();
    const w = meta.width ?? 800;
    const h = meta.height ?? 600;
    const padding = Math.round(input.fontSize * 0.6);
    const { x, y, anchor } = textPlacement(input.gravity, w, h, padding, input.fontSize);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<style>.wm{fill:${input.color};fill-opacity:${input.opacity};font-family:sans-serif;font-size:${input.fontSize}px;font-weight:bold}</style>
<text x="${x}" y="${y}" text-anchor="${anchor}" class="wm">${escapeXml(input.text)}</text>
</svg>`;

    const { data, info } = await sharp(buf, { failOnError: false })
      .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
      .toBuffer({ resolveWithObject: true });
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), data);
    return {
      outputPath: input.outputPath,
      width: info.width,
      height: info.height,
      sizeBytes: data.byteLength,
    };
  },
});
