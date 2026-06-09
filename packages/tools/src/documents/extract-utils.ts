/**
 * Pure helpers for `document.extract` — format inference, lightweight HTML→text
 * stripping, and EPUB spine resolution. No I/O and no heavy deps, so the logic
 * is fully unit-testable.
 */

export type SourceFormat = 'pdf' | 'docx' | 'html' | 'epub' | 'txt' | 'markdown';

/** Map a file extension to a supported extraction format. */
export function inferSourceFormat(path: string): SourceFormat {
  const ext = (path.split('.').pop() ?? '').toLowerCase();
  switch (ext) {
    case 'pdf':
      return 'pdf';
    case 'docx':
      return 'docx';
    case 'htm':
    case 'html':
    case 'xhtml':
      return 'html';
    case 'epub':
      return 'epub';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'txt':
    case 'text':
    case 'log':
      return 'txt';
    default:
      return 'txt';
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
};

/** Decode the small set of HTML entities we care about for plain-text output. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    const mapped = NAMED_ENTITIES[body.toLowerCase()];
    return mapped ?? whole;
  });
}

/**
 * Convert HTML to readable plain text: drop script/style, turn block-level
 * closing tags into line breaks, strip the remaining tags, decode entities and
 * collapse runaway whitespace.
 */
export function htmlToText(html: string): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|section|article|li|h[1-6]|tr|table|ul|ol|blockquote)>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodeHtmlEntities(s);
  s = s.replace(/[ \t\f\v]+/g, ' ');
  s = s.replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

export interface EpubManifestEntry {
  readonly id: string;
  readonly href: string;
}

/**
 * Given the parsed `content.opf` object (as produced by fast-xml-parser with
 * `ignoreAttributes: false` and attribute prefix `@_`) and the opf file path,
 * return the ordered list of content document paths (relative to the archive
 * root) following the spine.
 */
export function resolveEpubSpine(opf: unknown, opfPath: string): string[] {
  const pkg = (opf as Record<string, unknown>)?.package as Record<string, unknown> | undefined;
  if (!pkg) return [];
  const manifest = pkg.manifest as Record<string, unknown> | undefined;
  const spine = pkg.spine as Record<string, unknown> | undefined;
  if (!manifest || !spine) return [];

  const items = toArray(manifest.item);
  const idToHref = new Map<string, string>();
  for (const it of items) {
    const rec = it as Record<string, unknown>;
    const id = rec['@_id'];
    const href = rec['@_href'];
    if (typeof id === 'string' && typeof href === 'string') idToHref.set(id, href);
  }

  const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const refs = toArray(spine.itemref);
  const out: string[] = [];
  for (const ref of refs) {
    const idref = (ref as Record<string, unknown>)['@_idref'];
    if (typeof idref !== 'string') continue;
    const href = idToHref.get(idref);
    if (!href) continue;
    out.push(normalizeRelative(baseDir + href));
  }
  return out;
}

function toArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Collapse `./` and `..` segments in an archive-relative path. */
export function normalizeRelative(p: string): string {
  const parts = p.split('/');
  const stack: string[] = [];
  for (const seg of parts) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') stack.pop();
    else stack.push(seg);
  }
  return stack.join('/');
}
