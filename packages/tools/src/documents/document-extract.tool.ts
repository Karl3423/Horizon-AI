import { createRequire } from 'node:module';
import { defineTool } from '@horizon/tool-framework';
import { DecompressionGuard, assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import {
  type SourceFormat,
  htmlToText,
  inferSourceFormat,
  resolveEpubSpine,
} from './extract-utils.js';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    as: z.enum(['text', 'markdown']).default('text'),
    maxBytes: z.number().int().positive().max(50_000_000).default(10_000_000),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const Output = z
  .object({
    text: z.string(),
    format: z.enum(['text', 'markdown']),
    pages: z.number().int().nonnegative().optional(),
    truncated: z.boolean(),
    outputPath: z.string().optional(),
  })
  .strict();

async function readBytes(resolve: (p: string) => string, rel: string): Promise<Buffer> {
  const fs = await import('node:fs/promises');
  return fs.readFile(resolve(rel));
}

async function extractDocx(buf: Buffer, as: 'text' | 'markdown'): Promise<string> {
  const mammoth = (await import('mammoth')).default ?? (await import('mammoth'));
  if (as === 'markdown') {
    const { value } = await mammoth.convertToHtml({ buffer: buf });
    const TurndownService = (await import('turndown')).default;
    return new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(value);
  }
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return value;
}

async function extractEpub(buf: Buffer, as: 'text' | 'markdown'): Promise<string> {
  const unzipper = (await import('unzipper')).default;
  const { XMLParser } = await import('fast-xml-parser');
  const dir = await unzipper.Open.buffer(buf);
  const guard = new DecompressionGuard({ maxEntries: 5000 }, buf.length);

  const byPath = new Map<string, () => Promise<Buffer>>();
  for (const f of dir.files) {
    if (f.type === 'Directory') continue;
    byPath.set(f.path, () => f.buffer());
  }

  const opfEntry = [...byPath.keys()].find((p) => p.toLowerCase().endsWith('.opf'));
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  let order: string[] = [];
  if (opfEntry) {
    const opfBuf = await byPath.get(opfEntry)!();
    guard.addEntry(opfBuf.length, opfEntry);
    order = resolveEpubSpine(parser.parse(opfBuf.toString('utf8')), opfEntry);
  }
  if (order.length === 0) {
    order = [...byPath.keys()].filter((p) => /\.x?html?$/i.test(p)).sort();
  }

  const TurndownService = as === 'markdown' ? (await import('turndown')).default : null;
  const td = TurndownService
    ? new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' })
    : null;

  const parts: string[] = [];
  for (const rel of order) {
    const load = byPath.get(rel);
    if (!load) continue;
    const chunk = await load();
    guard.addEntry(chunk.length, rel);
    const html = chunk.toString('utf8');
    parts.push(td ? td.turndown(html) : htmlToText(html));
  }
  return parts.join('\n\n');
}

export const DocumentExtractTool = defineTool({
  id: 'document.extract',
  name: 'Extract Document Text',
  description:
    'Extracts plain text or Markdown from a workspace document. Supports PDF (.pdf), Word (.docx), HTML (.html/.htm/.xhtml), EPUB (.epub) and plain text/Markdown (.txt/.md). Use `as: "markdown"` to preserve structure (headings, lists) where the source allows; PDF and plain text always yield plain text. Ideal for preparing documents for RAG ingestion or summarisation. Optionally writes the result to `outputPath`.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const rel = assertSafeRelPath(input.sourcePath);
    const format: SourceFormat = inferSourceFormat(rel);

    let text: string;
    let pages: number | undefined;
    let effectiveAs: 'text' | 'markdown' = input.as;

    switch (format) {
      case 'txt': {
        text = (await ctx.workspace.readFile(rel)).content;
        effectiveAs = 'text';
        break;
      }
      case 'markdown': {
        text = (await ctx.workspace.readFile(rel)).content;
        // Markdown source is already markdown; as 'text' we return it verbatim.
        effectiveAs = input.as;
        break;
      }
      case 'html': {
        const html = (await ctx.workspace.readFile(rel)).content;
        if (input.as === 'markdown') {
          const TurndownService = (await import('turndown')).default;
          text = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(
            html,
          );
        } else {
          text = htmlToText(html);
        }
        break;
      }
      case 'docx': {
        text = await extractDocx(
          await readBytes(ctx.workspace.resolve.bind(ctx.workspace), rel),
          input.as,
        );
        break;
      }
      case 'epub': {
        text = await extractEpub(
          await readBytes(ctx.workspace.resolve.bind(ctx.workspace), rel),
          input.as,
        );
        break;
      }
      case 'pdf': {
        const pdfParse = createRequire(import.meta.url)('pdf-parse/lib/pdf-parse.js') as (
          data: Buffer | Uint8Array,
        ) => Promise<{ text: string; numpages: number }>;
        const buf = await readBytes(ctx.workspace.resolve.bind(ctx.workspace), rel);
        const parsed = await pdfParse(buf);
        text = parsed.text;
        pages = parsed.numpages;
        // PDFs carry no reliable block structure, so markdown == plain text.
        effectiveAs = 'text';
        break;
      }
      default: {
        throw new Error(`Unsupported source format for "${input.sourcePath}".`);
      }
    }

    let truncated = false;
    if (Buffer.byteLength(text, 'utf8') > input.maxBytes) {
      text = Buffer.from(text, 'utf8').subarray(0, input.maxBytes).toString('utf8');
      truncated = true;
    }

    let outputPath: string | undefined;
    if (input.outputPath) {
      outputPath = assertSafeRelPath(input.outputPath);
      await ctx.workspace.writeFile(outputPath, Buffer.from(text, 'utf8'));
    }

    return {
      text,
      format: effectiveAs,
      ...(pages !== undefined && { pages }),
      truncated,
      ...(outputPath !== undefined && { outputPath }),
    };
  },
});
