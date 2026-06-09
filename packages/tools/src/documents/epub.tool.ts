import { PassThrough } from 'node:stream';
import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import archiver from 'archiver';
import { z } from 'zod';
import {
  CONTAINER_XML,
  type EpubChapter,
  type EpubMeta,
  buildContentOpf,
  buildNcx,
  chapterFileName,
  chapterXhtml,
  chaptersFromMarkdown,
} from './epub-utils.js';
import { parseMarkdownToBlocks } from './markdown-blocks.js';

const ChapterSchema = z
  .object({
    title: z.string().min(1).max(300),
    markdown: z.string().max(5_000_000),
  })
  .strict();

const Input = z
  .object({
    title: z.string().min(1).max(300).default('Untitled'),
    author: z.string().max(300).default('Unknown'),
    language: z.string().min(2).max(10).default('en'),
    identifier: z.string().max(200).optional(),
    markdown: z.string().max(20_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    chapters: z.array(ChapterSchema).min(1).max(500).optional(),
    outputPath: z.string().min(1).max(512).default('book.epub'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    chapterCount: z.number().int().nonnegative(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const EpubCreateTool = defineTool({
  id: 'document.epub.create',
  name: 'Create EPUB',
  description:
    'Builds a valid EPUB e-book (pure-JS, no native deps) from Markdown. Either pass `chapters` (explicit title + markdown per chapter), or a single `markdown`/`sourcePath` document that is split into chapters at each top-level H1 heading. Saves the `.epub` to the workspace.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let chapters: EpubChapter[];
    if (input.chapters && input.chapters.length > 0) {
      chapters = input.chapters.map((c) => ({
        title: c.title,
        blocks: parseMarkdownToBlocks(c.markdown),
      }));
    } else {
      const md = input.sourcePath
        ? (await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath))).content
        : input.markdown;
      if (md === undefined) {
        throw new Error('Provide `chapters`, `markdown`, or `sourcePath`.');
      }
      chapters = chaptersFromMarkdown(md, input.title);
    }

    const meta: EpubMeta = {
      title: input.title,
      author: input.author,
      language: input.language,
      identifier: input.identifier ?? `urn:uuid:horizon-${Date.now()}`,
    };

    const out = new PassThrough();
    const chunks: Buffer[] = [];
    out.on('data', (c: Buffer) => chunks.push(c));
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(out);

    // The mimetype entry MUST be first and stored (uncompressed) per the spec.
    archive.append('application/epub+zip', { name: 'mimetype', store: true });
    archive.append(CONTAINER_XML, { name: 'META-INF/container.xml' });
    archive.append(buildContentOpf(meta, chapters), { name: 'OEBPS/content.opf' });
    archive.append(buildNcx(meta, chapters), { name: 'OEBPS/toc.ncx' });
    chapters.forEach((c, i) => {
      archive.append(chapterXhtml(c), { name: `OEBPS/${chapterFileName(i)}` });
    });

    await archive.finalize();
    await new Promise<void>((resolve) => out.on('end', resolve));
    const body = Buffer.concat(chunks);
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), body);
    return {
      outputPath: input.outputPath,
      chapterCount: chapters.length,
      sizeBytes: body.byteLength,
    };
  },
});
