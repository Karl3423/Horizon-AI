import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import sharp from 'sharp';
import { z } from 'zod';
import { type ChartSpec, renderChart } from './svg-chart.js';

const Input = z
  .object({
    type: z.enum(['bar', 'line', 'pie']),
    data: z
      .array(z.object({ label: z.string().max(120), value: z.number() }).strict())
      .min(1)
      .max(200),
    title: z.string().max(200).optional(),
    width: z.number().int().min(100).max(4000).default(640),
    height: z.number().int().min(100).max(4000).default(400),
    format: z.enum(['svg', 'png']).default('png'),
    outputPath: z.string().min(1).max(512).default('chart.png'),
    palette: z
      .array(z.string().regex(/^#[0-9a-fA-F]{3,8}$/))
      .max(24)
      .optional(),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    format: z.enum(['svg', 'png']),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const ChartRenderTool = defineTool({
  id: 'data.chart.render',
  name: 'Render Chart',
  description:
    'Renders a bar, line, or pie chart from `{label, value}` data points and saves it to the workspace as SVG or PNG. No native chart engine — a built-in SVG renderer is used (rasterized to PNG via sharp).',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const spec: ChartSpec = {
      type: input.type,
      data: input.data,
      width: input.width,
      height: input.height,
      ...(input.title && { title: input.title }),
      ...(input.palette && { palette: input.palette }),
    };
    const svg = renderChart(spec);

    let buf: Buffer;
    if (input.format === 'svg') {
      buf = Buffer.from(svg, 'utf8');
    } else {
      buf = await sharp(Buffer.from(svg)).png().toBuffer();
    }
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return { outputPath: input.outputPath, format: input.format, sizeBytes: buf.byteLength };
  },
});
