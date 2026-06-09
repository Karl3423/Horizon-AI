/**
 * Pure text helpers for `text.regex_extract` and `text.summarize_extractive`.
 * No LLM and no dependencies — frequency-based extractive summarization and a
 * safe global-regex iterator. Fully unit-testable.
 */

export interface RegexMatch {
  readonly match: string;
  readonly index: number;
  readonly groups: string[];
  readonly named: Record<string, string>;
}

/**
 * Find all matches of `pattern` in `text`. Always iterates globally and guards
 * against zero-width matches looping forever. `flags` must not include `g`
 * (it is added automatically). Throws on an invalid pattern.
 */
export function extractMatches(
  text: string,
  pattern: string,
  flags = '',
  limit = 1000,
): RegexMatch[] {
  const cleaned = flags.replace(/g/g, '');
  let re: RegExp;
  try {
    re = new RegExp(pattern, `${cleaned}g`);
  } catch (err) {
    throw new Error(`Invalid regular expression: ${(err as Error).message}`);
  }
  const out: RegexMatch[] = [];
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    out.push({
      match: m[0],
      index: m.index,
      groups: m.slice(1).map((g) => g ?? ''),
      named: m.groups ? { ...m.groups } : {},
    });
    if (out.length >= limit) break;
    if (m.index === re.lastIndex) re.lastIndex++; // avoid infinite loop on empty match
  }
  return out;
}

const STOPWORDS = new Set<string>([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'if',
  'then',
  'else',
  'of',
  'to',
  'in',
  'on',
  'at',
  'for',
  'with',
  'as',
  'by',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'they',
  'them',
  'their',
  'he',
  'she',
  'his',
  'her',
  'we',
  'our',
  'you',
  'your',
  'i',
  'me',
  'my',
  'from',
  'not',
  'no',
  'so',
  'than',
  'too',
  'very',
  'can',
  'will',
  'just',
  'do',
  'does',
  'did',
  'has',
  'have',
  'had',
  'which',
  'who',
  'whom',
  'what',
  'when',
  'where',
  'why',
  'how',
  'all',
  'any',
  'both',
  'each',
  'few',
  'more',
  'most',
  'other',
  'some',
  'such',
  'only',
  'own',
  'same',
  'about',
  'into',
  'over',
  'after',
  'before',
  'between',
]);

/** Split text into sentences (very small heuristic, keeps trailing fragments). */
export function splitSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized === '') return [];
  const matches = normalized.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g);
  return (matches ?? [normalized]).map((s) => s.trim()).filter((s) => s.length > 0);
}

function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

export interface SummaryResult {
  readonly summary: string;
  readonly sentences: string[];
  readonly totalSentences: number;
}

/**
 * Frequency-based extractive summary: score each sentence by the summed,
 * normalized frequency of its non-stopword tokens and return the top
 * `maxSentences`, re-ordered to match their original document order.
 */
export function summarizeExtractive(text: string, maxSentences = 3): SummaryResult {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) {
    return { summary: sentences.join(' '), sentences, totalSentences: sentences.length };
  }

  const freq = new Map<string, number>();
  for (const tok of tokenize(text)) {
    if (STOPWORDS.has(tok) || tok.length < 2) continue;
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }
  let maxFreq = 0;
  for (const v of freq.values()) if (v > maxFreq) maxFreq = v;
  if (maxFreq === 0) maxFreq = 1;

  const scored = sentences.map((sentence, idx) => {
    const toks = tokenize(sentence).filter((t) => !STOPWORDS.has(t) && t.length >= 2);
    let score = 0;
    for (const t of toks) score += (freq.get(t) ?? 0) / maxFreq;
    // Normalize by length to avoid favoring very long sentences.
    const norm = toks.length > 0 ? score / Math.sqrt(toks.length) : 0;
    return { idx, sentence, score: norm };
  });

  const chosen = [...scored]
    .sort((x, y) => y.score - x.score)
    .slice(0, maxSentences)
    .sort((x, y) => x.idx - y.idx);

  return {
    summary: chosen.map((c) => c.sentence).join(' '),
    sentences: chosen.map((c) => c.sentence),
    totalSentences: sentences.length,
  };
}
