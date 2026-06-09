import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import pptxgen from 'pptxgenjs';
import sharp from 'sharp';
import { z } from 'zod';
import { type ChartSpec, renderChart } from '../data/svg-chart.js';

const ChartSchema = z
  .object({
    type: z.enum(['bar', 'line', 'pie']),
    data: z
      .array(z.object({ label: z.string().max(120), value: z.number() }).strict())
      .min(1)
      .max(200),
    title: z.string().max(200).optional(),
    palette: z
      .array(z.string().regex(/^#[0-9a-fA-F]{3,8}$/))
      .max(24)
      .optional(),
  })
  .strict();

const SlideSchema = z
  .object({
    title: z.string().max(300).optional(),
    bullets: z.array(z.string().max(2000)).max(50).optional(),
    notes: z.string().max(5000).optional(),
    chart: ChartSchema.optional(),
    imagePath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Input = z
  .object({
    title: z.string().max(200).optional(),
    slides: z.array(SlideSchema).min(1).max(100),
    outputPath: z.string().min(1).max(512).default('presentation.pptx'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    slideCount: z.number().int().nonnegative(),
    imageCount: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

async function chartToPngDataUri(chart: z.infer<typeof ChartSchema>): Promise<string> {
  const spec: ChartSpec = {
    type: chart.type,
    data: chart.data,
    width: 720,
    height: 480,
    ...(chart.title && { title: chart.title }),
    ...(chart.palette && { palette: chart.palette }),
  };
  const svg = renderChart(spec);
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

export const PptxRichTool = defineTool({
  id: 'document.pptx.rich',
  name: 'Rich Presentation (with charts/images)',
  description:
    'Creates a PowerPoint where slides can embed a rendered chart (bar/line/pie, rasterized to PNG via the built-in SVG renderer) and/or a workspace image alongside the title and bullets. Use this instead of the basic pptx tool when slides need visuals. Layout auto-adjusts: bullets + visual split the slide; a visual alone is centered.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const pres = new pptxgen();
    if (input.title) pres.title = input.title;

    if (input.title) {
      const titleSlide = pres.addSlide();
      titleSlide.addText(input.title, {
        x: 0.5,
        y: 2.4,
        w: 9,
        h: 1.2,
        fontSize: 36,
        bold: true,
        align: 'center',
      });
    }

    let imageCount = 0;
    for (const s of input.slides) {
      const slide = pres.addSlide();
      if (s.title) {
        slide.addText(s.title, { x: 0.5, y: 0.3, w: 9, h: 0.8, fontSize: 24, bold: true });
      }

      let visualData: string | null = null;
      if (s.chart) {
        visualData = await chartToPngDataUri(s.chart);
      } else if (s.imagePath) {
        const fs = await import('node:fs/promises');
        const buf = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(s.imagePath)));
        const meta = await sharp(buf).metadata();
        const fmt = meta.format === 'jpeg' ? 'jpeg' : meta.format === 'gif' ? 'gif' : 'png';
        visualData = `data:image/${fmt};base64,${buf.toString('base64')}`;
      }

      const bullets = s.bullets ?? [];
      const hasVisual = visualData !== null;
      const hasBullets = bullets.length > 0;

      if (hasBullets) {
        slide.addText(
          bullets.map((b) => ({ text: b, options: { bullet: true } })),
          { x: 0.5, y: 1.3, w: hasVisual ? 4.3 : 9, h: 5, fontSize: 16, valign: 'top' },
        );
      }
      if (hasVisual && visualData) {
        imageCount += 1;
        if (hasBullets) {
          slide.addImage({ data: visualData, x: 5.1, y: 1.3, w: 4.4, h: 3.6 });
        } else {
          slide.addImage({ data: visualData, x: 1.5, y: 1.4, w: 7, h: 4.8 });
        }
      }
      if (s.notes) slide.addNotes(s.notes);
    }

    const buf = (await pres.write({ outputType: 'nodebuffer' })) as Buffer;
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      slideCount: input.slides.length,
      imageCount,
      sizeBytes: buf.byteLength,
    };
  },
});
