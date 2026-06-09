/**
 * Pure placeholder-substitution helper for `document.docx.from_template`.
 * Replaces `{{ path.to.value }}` tokens inside a Word XML part with values
 * pulled from a data object (dotted paths supported). Values are XML-escaped.
 *
 * Note: tokens must be contiguous text within a single run — split runs are a
 * known limitation of naive docx templating and the tool documents this.
 */

export type OnMissing = 'keep' | 'empty' | 'error';

const TOKEN = /\{\{\s*([\w.$-]+)\s*\}\}/g;

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolvePath(data: unknown, path: string): unknown {
  let cur: unknown = data;
  for (const part of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export interface FillResult {
  readonly xml: string;
  readonly replaced: number;
  readonly missing: string[];
}

export function fillPlaceholders(
  xml: string,
  data: Record<string, unknown>,
  onMissing: OnMissing = 'keep',
): FillResult {
  let replaced = 0;
  const missing: string[] = [];
  const out = xml.replace(TOKEN, (whole, key: string) => {
    const value = resolvePath(data, key);
    if (value === undefined || value === null) {
      if (!missing.includes(key)) missing.push(key);
      if (onMissing === 'error') throw new Error(`Missing template value for "${key}".`);
      if (onMissing === 'empty') {
        replaced += 1;
        return '';
      }
      return whole; // keep
    }
    replaced += 1;
    const str = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return escapeXml(str);
  });
  return { xml: out, replaced, missing };
}

/** Word XML parts that carry visible text and should be templated. */
export function isTextPart(entryPath: string): boolean {
  return /^word\/(document\.xml|header\d*\.xml|footer\d*\.xml)$/.test(entryPath);
}
