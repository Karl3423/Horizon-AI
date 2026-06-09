/**
 * Pure helpers that build the textual parts of an EPUB (EPUB 2 compatible)
 * from Markdown: per-chapter XHTML plus the container/OPF/NCX metadata files.
 * The `document.epub.create` tool zips these (with a stored `mimetype` entry)
 * via archiver. No dependencies here so everything is unit-testable.
 */
import { type DocBlock, parseMarkdownToBlocks } from './markdown-blocks.js';

export interface EpubChapter {
  readonly title: string;
  readonly blocks: DocBlock[];
}

export interface EpubMeta {
  readonly title: string;
  readonly author: string;
  readonly language: string;
  readonly identifier: string;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Convert a single line of inline markdown into safe XHTML. */
export function inlineToHtml(s: string): string {
  // Escape first, then re-introduce a small, controlled set of inline tags.
  let out = escapeXml(s);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Links: [label](href) — href was escaped, which keeps it safe as an attribute.
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  return out;
}

function blockToHtml(b: DocBlock): string {
  switch (b.type) {
    case 'heading':
      return `<h${b.level}>${inlineToHtml(b.text)}</h${b.level}>`;
    case 'paragraph':
      return `<p>${inlineToHtml(b.text)}</p>`;
    case 'bullets':
      return `<ul>\n${b.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('\n')}\n</ul>`;
    case 'numbered':
      return `<ol>\n${b.items.map((i) => `<li>${inlineToHtml(i)}</li>`).join('\n')}\n</ol>`;
    case 'quote':
      return `<blockquote><p>${inlineToHtml(b.text)}</p></blockquote>`;
    case 'code':
      return `<pre><code>${escapeXml(b.text)}</code></pre>`;
    case 'pageBreak':
      return '<hr/>';
    default:
      return '';
  }
}

export function chapterXhtml(chapter: EpubChapter): string {
  const body = chapter.blocks.map(blockToHtml).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(chapter.title)}</title>
</head>
<body>
${body}
</body>
</html>`;
}

/** Split a Markdown document into chapters at each top-level (H1) heading. */
export function chaptersFromMarkdown(md: string, fallbackTitle: string): EpubChapter[] {
  const blocks = parseMarkdownToBlocks(md);
  const chapters: EpubChapter[] = [];
  let current: EpubChapter | null = null;
  for (const b of blocks) {
    if (b.type === 'heading' && b.level === 1) {
      current = { title: b.text, blocks: [b] };
      chapters.push(current);
      continue;
    }
    if (!current) {
      current = { title: fallbackTitle, blocks: [] };
      chapters.push(current);
    }
    current.blocks.push(b);
  }
  if (chapters.length === 0) {
    chapters.push({ title: fallbackTitle, blocks: [{ type: 'paragraph', text: '' }] });
  }
  return chapters;
}

export const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

export function chapterFileName(index: number): string {
  return `chapter-${String(index + 1).padStart(3, '0')}.xhtml`;
}

export function buildContentOpf(meta: EpubMeta, chapters: ReadonlyArray<EpubChapter>): string {
  const manifestItems = chapters
    .map(
      (_c, i) =>
        `    <item id="chap${i + 1}" href="${chapterFileName(i)}" media-type="application/xhtml+xml"/>`,
    )
    .join('\n');
  const spineItems = chapters.map((_c, i) => `    <itemref idref="chap${i + 1}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:title>${escapeXml(meta.title)}</dc:title>
    <dc:creator opf:role="aut">${escapeXml(meta.author)}</dc:creator>
    <dc:language>${escapeXml(meta.language)}</dc:language>
    <dc:identifier id="bookid">${escapeXml(meta.identifier)}</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
</package>`;
}

export function buildNcx(meta: EpubMeta, chapters: ReadonlyArray<EpubChapter>): string {
  const navPoints = chapters
    .map(
      (c, i) => `    <navPoint id="nav${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${escapeXml(c.title)}</text></navLabel>
      <content src="${chapterFileName(i)}"/>
    </navPoint>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(meta.identifier)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(meta.title)}</text></docTitle>
  <navMap>
${navPoints}
  </navMap>
</ncx>`;
}
