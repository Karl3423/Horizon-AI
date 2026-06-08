/**
 * Lightweight Markdown → Block parser shared by the PDF / DOCX / PPTX tools.
 *
 * Intentionally tiny — it does not try to be CommonMark-correct. It supports
 * the constructs that the WriterAgent emits in practice: ATX headings,
 * paragraphs, blockquotes, fenced code blocks, ordered/unordered lists.
 * Inline `**bold**`, `*italic*`, and `[text](url)` are passed through to the
 * paragraph block as-is so each renderer can decide how to handle them.
 */

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; language: string | null; text: string }
  | { type: 'pageBreak' };

export function parseMarkdownToBlocks(md: string): DocBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: DocBlock[] = [];
  let buf: string[] = [];
  let bullets: string[] = [];
  let numbered: string[] = [];
  let inCode = false;
  let codeLang: string | null = null;
  let codeBuf: string[] = [];

  const flushParagraph = () => {
    if (buf.length === 0) return;
    out.push({ type: 'paragraph', text: buf.join(' ').trim() });
    buf = [];
  };
  const flushBullets = () => {
    if (bullets.length === 0) return;
    out.push({ type: 'bullets', items: bullets.slice() });
    bullets = [];
  };
  const flushNumbered = () => {
    if (numbered.length === 0) return;
    out.push({ type: 'numbered', items: numbered.slice() });
    numbered = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushNumbered();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();

    if (inCode) {
      if (line.startsWith('```')) {
        out.push({ type: 'code', language: codeLang, text: codeBuf.join('\n') });
        codeBuf = [];
        codeLang = null;
        inCode = false;
        continue;
      }
      codeBuf.push(raw);
      continue;
    }

    if (line.startsWith('```')) {
      flushAll();
      inCode = true;
      codeLang = line.slice(3).trim() || null;
      continue;
    }

    if (line.trim().length === 0) {
      flushAll();
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushAll();
      const level = Math.min(heading[1]!.length, 3) as 1 | 2 | 3;
      out.push({ type: 'heading', level, text: heading[2]!.trim() });
      continue;
    }

    if (/^---+\s*$/.test(line) || /^\*\*\*+\s*$/.test(line)) {
      flushAll();
      out.push({ type: 'pageBreak' });
      continue;
    }

    if (line.startsWith('> ')) {
      flushAll();
      out.push({ type: 'quote', text: line.slice(2).trim() });
      continue;
    }

    const ul = /^[\s]*[-*+]\s+(.*)$/.exec(line);
    if (ul) {
      flushParagraph();
      flushNumbered();
      bullets.push(ul[1]!.trim());
      continue;
    }
    const ol = /^[\s]*\d+\.\s+(.*)$/.exec(line);
    if (ol) {
      flushParagraph();
      flushBullets();
      numbered.push(ol[1]!.trim());
      continue;
    }

    flushBullets();
    flushNumbered();
    buf.push(line.trim());
  }

  if (inCode && codeBuf.length > 0) {
    out.push({ type: 'code', language: codeLang, text: codeBuf.join('\n') });
  }
  flushAll();
  return out;
}

/**
 * Strip simple inline markdown (`**bold**`, `*italic*`, `[label](url)`,
 * `` `code` ``) for renderers that cannot represent it (plain pdfkit text).
 */
export function stripInlineMarkdown(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}
