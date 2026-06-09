import { defineTool } from '@horizon/tool-framework';
import pptxgen from 'pptxgenjs';
import { z } from 'zod';
import { type DocBlock, parseMarkdownToBlocks, stripInlineMarkdown } from './markdown-blocks.js';

const SlideSchema = z.object({
  title: z.string(),
  bullets: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const Input = z.object({
  title: z.string().max(200).optional(),
  outputPath: z.string().min(1).max(512).default('presentation.pptx'),
  sourcePath: z.string().min(1).max(512).optional(),
  slides: z.array(SlideSchema).min(1).max(100).optional(),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

interface SlideData {
  title: string;
  bullets: string[];
  notes?: string;
}

/**
 * Convert a flat block stream into slides.
 * Heuristic: every H1 starts a new slide titled by the heading; H2/H3 below
 * become bullet sub-headings; paragraphs become bullet lines; bullet lists
 * are appended directly. The first H1 becomes the title slide.
 */
function blocksToSlides(
  blocks: DocBlock[],
  deckTitle?: string,
): { title?: string; slides: SlideData[] } {
  const slides: SlideData[] = [];
  let current: SlideData | null = null;
  let titleFromDoc: string | undefined = deckTitle;

  const flush = () => {
    if (!current) return;
    if (current.title || current.bullets.length > 0) slides.push(current);
    current = null;
  };

  for (const b of blocks) {
    if (b.type === 'heading' && b.level === 1) {
      if (!titleFromDoc) titleFromDoc = stripInlineMarkdown(b.text);
      flush();
      current = { title: stripInlineMarkdown(b.text), bullets: [] };
      continue;
    }
    if (b.type === 'heading' && (b.level === 2 || b.level === 3)) {
      if (!current) {
        current = { title: stripInlineMarkdown(b.text), bullets: [] };
      } else {
        flush();
        current = { title: stripInlineMarkdown(b.text), bullets: [] };
      }
      continue;
    }
    if (!current) current = { title: titleFromDoc ?? 'Overview', bullets: [] };

    if (b.type === 'paragraph') {
      current.bullets.push(stripInlineMarkdown(b.text));
    } else if (b.type === 'bullets' || b.type === 'numbered') {
      for (const it of b.items) current.bullets.push(stripInlineMarkdown(it));
    } else if (b.type === 'quote') {
      current.bullets.push(`“${stripInlineMarkdown(b.text)}”`);
    }
  }
  flush();

  if (slides.length === 0) {
    slides.push({ title: titleFromDoc ?? 'Presentation', bullets: [] });
  }
  return { ...(titleFromDoc && { title: titleFromDoc }), slides };
}

export const CreatePptxTool = defineTool({
  id: 'document.pptx.create',
  name: 'Create Presentation',
  description:
    'Renders a PowerPoint presentation and saves it into the workspace. Two modes: (a) `sourcePath` — convert an existing Markdown file from the workspace into slides (each H1/H2 becomes a slide, bullet lists become bullets); (b) `slides` — explicit slide list with title, bullets, and notes.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    let slides: SlideData[];
    let deckTitle = input.title;

    if (input.sourcePath) {
      const { content } = await ctx.workspace.readFile(input.sourcePath);
      const blocks = parseMarkdownToBlocks(content);
      const fromMd = blocksToSlides(blocks, deckTitle);
      slides = fromMd.slides;
      if (!deckTitle) deckTitle = fromMd.title;
    } else if (input.slides && input.slides.length > 0) {
      slides = input.slides.map((s) => ({
        title: s.title,
        bullets: s.bullets ?? [],
        ...(s.notes && { notes: s.notes }),
      }));
    } else {
      throw new Error('Either `sourcePath` or `slides` must be provided.');
    }

    const pres = new pptxgen();
    if (deckTitle) pres.title = deckTitle;

    if (deckTitle && slides[0]?.title !== deckTitle) {
      const titleSlide = pres.addSlide();
      titleSlide.addText(deckTitle, {
        x: 0.5,
        y: 2.4,
        w: 9,
        h: 1.2,
        fontSize: 36,
        bold: true,
        align: 'center',
      });
    }

    for (const s of slides) {
      const slide = pres.addSlide();
      slide.addText(s.title, {
        x: 0.5,
        y: 0.4,
        w: 9,
        h: 0.8,
        fontSize: 24,
        bold: true,
      });
      if (s.bullets.length > 0) {
        slide.addText(
          s.bullets.map((b) => ({ text: b, options: { bullet: true } })),
          {
            x: 0.5,
            y: 1.4,
            w: 9,
            h: 5,
            fontSize: 16,
          },
        );
      }
      if (s.notes) slide.addNotes(s.notes);
    }

    const buf = (await pres.write({ outputType: 'nodebuffer' })) as Buffer;
    await ctx.workspace.writeFile(input.outputPath, buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
