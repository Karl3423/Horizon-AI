import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { type DocBlock, parseMarkdownToBlocks, stripInlineMarkdown } from './markdown-blocks.js';

export type DocFormat = 'markdown' | 'html' | 'docx' | 'pdf';

/** Map a path extension to a convertible document format, or null if unknown. */
export function inferDocFormat(path: string): DocFormat | null {
  const ext = (path.split('.').pop() ?? '').toLowerCase();
  switch (ext) {
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'html':
    case 'htm':
    case 'xhtml':
      return 'html';
    case 'docx':
      return 'docx';
    case 'pdf':
      return 'pdf';
    default:
      return null;
  }
}

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    from: z.enum(['markdown', 'html', 'docx', 'pdf']).optional(),
    to: z.enum(['markdown', 'html', 'docx', 'pdf']),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

function blocksToDocxParagraphs(blocks: DocBlock[]): Paragraph[] {
  const out: Paragraph[] = [];
  for (const b of blocks) {
    if (b.type === 'heading') {
      const heading =
        b.level === 1
          ? HeadingLevel.HEADING_1
          : b.level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
      out.push(new Paragraph({ text: stripInlineMarkdown(b.text), heading }));
    } else if (b.type === 'paragraph') {
      out.push(new Paragraph({ children: [new TextRun({ text: stripInlineMarkdown(b.text) })] }));
    } else if (b.type === 'bullets') {
      for (const it of b.items)
        out.push(new Paragraph({ text: stripInlineMarkdown(it), bullet: { level: 0 } }));
    } else if (b.type === 'numbered') {
      b.items.forEach((it, i) =>
        out.push(
          new Paragraph({
            children: [new TextRun({ text: `${i + 1}. ${stripInlineMarkdown(it)}` })],
          }),
        ),
      );
    } else if (b.type === 'quote') {
      out.push(
        new Paragraph({
          children: [new TextRun({ text: stripInlineMarkdown(b.text), italics: true })],
          indent: { left: 360 },
        }),
      );
    } else if (b.type === 'code') {
      for (const line of b.text.split('\n')) {
        out.push(new Paragraph({ children: [new TextRun({ text: line, font: 'Courier New' })] }));
      }
    }
  }
  return out;
}

async function blocksToPdf(blocks: DocBlock[]): Promise<Buffer> {
  const doc = new PDFDocument({ margin: 54 });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', resolve));
  for (const b of blocks) {
    if (b.type === 'heading') {
      const size = b.level === 1 ? 18 : b.level === 2 ? 14 : 12;
      doc.font('Helvetica-Bold').fontSize(size).text(stripInlineMarkdown(b.text)).moveDown(0.3);
    } else if (b.type === 'paragraph') {
      doc.font('Helvetica').fontSize(11).text(stripInlineMarkdown(b.text)).moveDown(0.4);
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
      doc.font('Courier').fontSize(10).text(b.text).moveDown(0.4);
    } else if (b.type === 'pageBreak') {
      doc.addPage();
    }
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}

const DEFAULT_OUTPUT_EXT: Record<DocFormat, string> = {
  markdown: 'md',
  html: 'html',
  docx: 'docx',
  pdf: 'pdf',
};

export const DocumentConvertTool = defineTool({
  id: 'document.convert',
  name: 'Convert Document',
  description:
    'Converts a workspace document between Markdown, HTML, DOCX and PDF. Source must be Markdown or HTML (these are normalised to Markdown internally); the target may be Markdown, HTML, DOCX or PDF. `from` is inferred from the file extension when omitted. (For extracting text out of an existing PDF/DOCX/EPUB use `document.extract` instead.)',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const rel = assertSafeRelPath(input.sourcePath);
    const from = input.from ?? inferDocFormat(rel);
    if (!from) {
      throw new Error(
        `Cannot infer source format from "${input.sourcePath}"; pass \`from\` explicitly.`,
      );
    }
    if (from === 'docx' || from === 'pdf') {
      throw new Error(
        `document.convert cannot read ${from.toUpperCase()} as a source (those are binary). Use document.extract to get text/markdown first.`,
      );
    }

    // Normalise source to Markdown.
    const { content } = await ctx.workspace.readFile(rel);
    let markdown: string;
    if (from === 'markdown') {
      markdown = content;
    } else {
      // from === 'html'
      const TurndownService = (await import('turndown')).default;
      markdown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(
        content,
      );
    }

    const outRel = assertSafeRelPath(
      input.outputPath ?? `converted.${DEFAULT_OUTPUT_EXT[input.to]}`,
    );

    let body: Buffer;
    switch (input.to) {
      case 'markdown': {
        body = Buffer.from(markdown, 'utf8');
        break;
      }
      case 'html': {
        const { marked } = await import('marked');
        const html = await marked.parse(markdown, { async: true });
        body = Buffer.from(String(html), 'utf8');
        break;
      }
      case 'docx': {
        const doc = new Document({
          sections: [{ children: blocksToDocxParagraphs(parseMarkdownToBlocks(markdown)) }],
        });
        body = await Packer.toBuffer(doc);
        break;
      }
      case 'pdf': {
        body = await blocksToPdf(parseMarkdownToBlocks(markdown));
        break;
      }
      default: {
        throw new Error(`Unsupported target format: ${String(input.to)}`);
      }
    }

    await ctx.workspace.writeFile(outRel, body);
    return { outputPath: outRel, sizeBytes: body.byteLength };
  },
});
