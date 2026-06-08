import { z } from 'zod';
import PDFDocument from 'pdfkit';
import { defineTool } from '@horizon/tool-framework';
import {
  parseMarkdownToBlocks,
  stripInlineMarkdown,
  type DocBlock,
} from './markdown-blocks.js';

const BlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('heading'), level: z.number().int().min(1).max(3), text: z.string() }),
  z.object({ type: z.literal('paragraph'), text: z.string() }),
  z.object({ type: z.literal('bullets'), items: z.array(z.string()).min(1) }),
  z.object({ type: z.literal('numbered'), items: z.array(z.string()).min(1) }),
  z.object({ type: z.literal('quote'), text: z.string() }),
  z.object({ type: z.literal('code'), language: z.string().nullable().default(null), text: z.string() }),
  z.object({ type: z.literal('pageBreak') }),
]);

const Input = z.object({
  title: z.string().max(200).optional(),
  author: z.string().max(200).optional(),
  outputPath: z.string().min(1).max(512).default('document.pdf'),
  /**
   * If provided, the tool reads the markdown file at this workspace path
   * and renders it. Mutually exclusive with `blocks` (sourcePath wins).
   */
  sourcePath: z.string().min(1).max(512).optional(),
  blocks: z.array(BlockSchema).optional(),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export const CreatePDFTool = defineTool({
  id: 'document.pdf.create',
  name: 'Create PDF',
  description:
    'Renders a PDF and saves it into the workspace. Two modes: (a) `sourcePath` — render an existing Markdown file from the workspace (preferred for reports produced by writer.report); (b) `blocks` — render a structured block list (heading/paragraph/bullets/numbered/quote/code/pageBreak).',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    let blocks: DocBlock[];
    let title = input.title;
    if (input.sourcePath) {
      const { content } = await ctx.workspace.readFile(input.sourcePath);
      blocks = parseMarkdownToBlocks(content);
      if (!title) {
        const firstHeading = blocks.find((b) => b.type === 'heading' && b.level === 1);
        if (firstHeading && firstHeading.type === 'heading') title = firstHeading.text;
      }
    } else if (input.blocks && input.blocks.length > 0) {
      blocks = input.blocks as DocBlock[];
    } else {
      throw new Error('Either `sourcePath` or `blocks` must be provided.');
    }

    const doc = new PDFDocument({
      info: {
        ...(title && { Title: title }),
        ...(input.author && { Author: input.author }),
      },
      margin: 54,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<void>((resolve) => doc.on('end', resolve));

    if (title) {
      doc.font('Helvetica-Bold').fontSize(22).text(title).moveDown(0.6);
    }

    for (const b of blocks) {
      if (b.type === 'heading') {
        const size = b.level === 1 ? 18 : b.level === 2 ? 14 : 12;
        doc
          .font('Helvetica-Bold')
          .fontSize(size)
          .text(stripInlineMarkdown(b.text))
          .moveDown(0.3);
      } else if (b.type === 'paragraph') {
        doc
          .font('Helvetica')
          .fontSize(11)
          .text(stripInlineMarkdown(b.text), { align: 'left' })
          .moveDown(0.4);
      } else if (b.type === 'bullets') {
        doc.font('Helvetica').fontSize(11);
        for (const it of b.items) doc.text(`• ${stripInlineMarkdown(it)}`);
        doc.moveDown(0.4);
      } else if (b.type === 'numbered') {
        doc.font('Helvetica').fontSize(11);
        b.items.forEach((it, i) => doc.text(`${i + 1}. ${stripInlineMarkdown(it)}`));
        doc.moveDown(0.4);
      } else if (b.type === 'quote') {
        doc
          .font('Helvetica-Oblique')
          .fontSize(11)
          .fillColor('#555')
          .text(stripInlineMarkdown(b.text), { indent: 16 })
          .fillColor('black')
          .moveDown(0.4);
      } else if (b.type === 'code') {
        doc.font('Courier').fontSize(10).text(b.text, { align: 'left' }).moveDown(0.4);
      } else if (b.type === 'pageBreak') {
        doc.addPage();
      }
    }
    doc.end();
    await done;
    const body = Buffer.concat(chunks);
    await ctx.workspace.writeFile(input.outputPath, body);
    return { outputPath: input.outputPath, sizeBytes: body.byteLength };
  },
});
