import { defineTool } from '@horizon/tool-framework';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { z } from 'zod';
import { type DocBlock, parseMarkdownToBlocks, stripInlineMarkdown } from './markdown-blocks.js';

const BlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('heading'), level: z.number().int().min(1).max(3), text: z.string() }),
  z.object({ type: z.literal('paragraph'), text: z.string(), bold: z.boolean().default(false) }),
  z.object({ type: z.literal('bullets'), items: z.array(z.string()).min(1) }),
  z.object({ type: z.literal('numbered'), items: z.array(z.string()).min(1) }),
  z.object({ type: z.literal('quote'), text: z.string() }),
  z.object({
    type: z.literal('code'),
    language: z.string().nullable().default(null),
    text: z.string(),
  }),
]);

const Input = z.object({
  title: z.string().max(200).optional(),
  outputPath: z.string().min(1).max(512).default('document.docx'),
  sourcePath: z.string().min(1).max(512).optional(),
  blocks: z.array(BlockSchema).optional(),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

function blockToParagraphs(b: DocBlock): Paragraph[] {
  if (b.type === 'heading') {
    const heading =
      b.level === 1
        ? HeadingLevel.HEADING_1
        : b.level === 2
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;
    return [new Paragraph({ text: stripInlineMarkdown(b.text), heading })];
  }
  if (b.type === 'paragraph') {
    return [new Paragraph({ children: [new TextRun({ text: stripInlineMarkdown(b.text) })] })];
  }
  if (b.type === 'bullets') {
    return b.items.map(
      (it) => new Paragraph({ text: stripInlineMarkdown(it), bullet: { level: 0 } }),
    );
  }
  if (b.type === 'numbered') {
    return b.items.map(
      (it, i) =>
        new Paragraph({
          children: [new TextRun({ text: `${i + 1}. ${stripInlineMarkdown(it)}` })],
        }),
    );
  }
  if (b.type === 'quote') {
    return [
      new Paragraph({
        children: [new TextRun({ text: stripInlineMarkdown(b.text), italics: true })],
        indent: { left: 360 },
      }),
    ];
  }
  if (b.type === 'code') {
    return b.text
      .split('\n')
      .map(
        (line) => new Paragraph({ children: [new TextRun({ text: line, font: 'Courier New' })] }),
      );
  }
  return [];
}

export const CreateDocxTool = defineTool({
  id: 'document.docx.create',
  name: 'Create DOCX',
  description:
    'Renders a Microsoft Word document and saves it into the workspace. Two modes: (a) `sourcePath` — render an existing Markdown file from the workspace; (b) `blocks` — render a structured block list (heading/paragraph/bullets/numbered/quote/code).',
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

    const children: Paragraph[] = [];
    if (title) {
      children.push(new Paragraph({ text: title, heading: HeadingLevel.TITLE }));
    }
    for (const b of blocks) children.push(...blockToParagraphs(b));

    const doc = new Document({ sections: [{ children }] });
    const body = await Packer.toBuffer(doc);
    await ctx.workspace.writeFile(input.outputPath, body);
    return { outputPath: input.outputPath, sizeBytes: body.byteLength };
  },
});
