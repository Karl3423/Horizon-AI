/**
 * Pure helpers for `files.search`: a small glob→RegExp compiler and a
 * line-oriented matcher. No dependencies, fully unit-testable.
 */

function escapeRegExp(s: string): string {
  return s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compile a glob pattern into a RegExp anchored to the whole path.
 * Supports `*` (within a path segment), `**` (across segments), `?`
 * (single non-separator char) and `{a,b}` alternation.
 */
export function globToRegExp(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // `**` → any chars including separators. Swallow an optional trailing slash.
        i++;
        if (glob[i + 1] === '/') i++;
        re += '.*';
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if (c === '{') {
      const close = glob.indexOf('}', i);
      if (close > i) {
        const alts = glob
          .slice(i + 1, close)
          .split(',')
          .map(escapeRegExp);
        re += `(?:${alts.join('|')})`;
        i = close;
      } else {
        re += '\\{';
      }
    } else {
      re += escapeRegExp(c);
    }
  }
  return new RegExp(`^${re}$`);
}

export function matchesGlob(path: string, glob: string): boolean {
  return globToRegExp(glob).test(path);
}

export interface LineMatch {
  readonly line: number;
  readonly text: string;
}

/**
 * Search `content` line by line. `pattern` is treated as a regular expression
 * when `regex` is true, otherwise as a case-sensitive literal substring.
 */
export function searchLines(
  content: string,
  pattern: string,
  regex: boolean,
  maxResults: number,
): LineMatch[] {
  const matches: LineMatch[] = [];
  const lines = content.split('\n');
  const re = regex ? new RegExp(pattern) : null;
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]!;
    const hit = re ? re.test(text) : text.includes(pattern);
    if (hit) {
      matches.push({ line: i + 1, text: text.slice(0, 1000) });
      if (matches.length >= maxResults) break;
    }
  }
  return matches;
}
