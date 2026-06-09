import { describe, expect, it } from 'vitest';
import {
  type EpubMeta,
  buildContentOpf,
  buildNcx,
  chapterFileName,
  chapterXhtml,
  chaptersFromMarkdown,
  escapeXml,
  inlineToHtml,
} from '../documents/epub-utils.js';

const meta: EpubMeta = {
  title: 'My Book',
  author: 'Ada',
  language: 'en',
  identifier: 'urn:uuid:test',
};

describe('escapeXml / inlineToHtml', () => {
  it('escapes XML metacharacters', () => {
    expect(escapeXml('a & b < c > "d"')).toBe('a &amp; b &lt; c &gt; &quot;d&quot;');
  });
  it('converts inline markdown to safe html', () => {
    expect(inlineToHtml('**bold** and *em* and `code`')).toBe(
      '<strong>bold</strong> and <em>em</em> and <code>code</code>',
    );
    expect(inlineToHtml('[link](http://x.com)')).toBe('<a href="http://x.com">link</a>');
  });
});

describe('chaptersFromMarkdown', () => {
  it('splits at top-level headings', () => {
    const chapters = chaptersFromMarkdown('# One\ntext\n# Two\nmore', 'Fallback');
    expect(chapters).toHaveLength(2);
    expect(chapters[0]?.title).toBe('One');
    expect(chapters[1]?.title).toBe('Two');
  });
  it('uses fallback title for leading content', () => {
    const chapters = chaptersFromMarkdown('intro text\n# Real', 'Fallback');
    expect(chapters[0]?.title).toBe('Fallback');
  });
});

describe('opf / ncx / xhtml generation', () => {
  const chapters = chaptersFromMarkdown('# One\nhello\n# Two\nworld', 'Book');

  it('emits valid-looking xhtml per chapter', () => {
    const xhtml = chapterXhtml(chapters[0]!);
    expect(xhtml).toContain('<title>One</title>');
    expect(xhtml).toContain('<h1>One</h1>');
    expect(xhtml).toContain('xmlns="http://www.w3.org/1999/xhtml"');
  });

  it('lists every chapter in the manifest and spine', () => {
    const opf = buildContentOpf(meta, chapters);
    expect(opf).toContain('<dc:title>My Book</dc:title>');
    expect(opf).toContain(`href="${chapterFileName(0)}"`);
    expect(opf).toContain('<itemref idref="chap2"/>');
  });

  it('builds a navMap with one entry per chapter', () => {
    const ncx = buildNcx(meta, chapters);
    expect(ncx.match(/<navPoint/g) ?? []).toHaveLength(2);
    expect(ncx).toContain('<text>One</text>');
  });
});
