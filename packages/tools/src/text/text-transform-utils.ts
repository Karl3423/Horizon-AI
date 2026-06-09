/**
 * Pure text helpers backing `text.case` and `text.wordcount`. Case conversion
 * tokenizes on separators *and* camelCase boundaries so any input style can be
 * re-cased. Word/char statistics are Unicode-aware. No dependencies.
 */

export type CaseStyle =
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'kebab'
  | 'constant'
  | 'title'
  | 'sentence'
  | 'lower'
  | 'upper';

export function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
}

const cap = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

export function convertCase(input: string, style: CaseStyle): string {
  const words = splitWords(input);
  switch (style) {
    case 'camel':
      return words.map((w, i) => (i === 0 ? w.toLowerCase() : cap(w))).join('');
    case 'pascal':
      return words.map(cap).join('');
    case 'snake':
      return words.map((w) => w.toLowerCase()).join('_');
    case 'kebab':
      return words.map((w) => w.toLowerCase()).join('-');
    case 'constant':
      return words.map((w) => w.toUpperCase()).join('_');
    case 'title':
      return words.map(cap).join(' ');
    case 'sentence': {
      if (words.length === 0) return '';
      const lower = words.map((w) => w.toLowerCase());
      const first = lower[0] as string;
      lower[0] = first.charAt(0).toUpperCase() + first.slice(1);
      return lower.join(' ');
    }
    case 'lower':
      return input.toLowerCase();
    case 'upper':
      return input.toUpperCase();
  }
}

export interface TextStats {
  readonly words: number;
  readonly characters: number;
  readonly charactersNoSpaces: number;
  readonly sentences: number;
  readonly lines: number;
  readonly paragraphs: number;
  readonly readingTimeMinutes: number;
  readonly speakingTimeMinutes: number;
}

export function textStats(
  text: string,
  wordsPerMinute = 200,
  wordsPerMinuteSpeaking = 130,
): TextStats {
  const words = (text.match(/[\p{L}\p{N}']+/gu) ?? []).length;
  const characters = [...text].length;
  const charactersNoSpaces = [...text.replace(/\s/g, '')].length;
  const sentences = (text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? []).length || (text.trim() ? 1 : 0);
  const lines = text === '' ? 0 : text.split(/\r\n|\r|\n/).length;
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0).length;
  return {
    words,
    characters,
    charactersNoSpaces,
    sentences,
    lines,
    paragraphs,
    readingTimeMinutes: Math.round((words / wordsPerMinute) * 100) / 100,
    speakingTimeMinutes: Math.round((words / wordsPerMinuteSpeaking) * 100) / 100,
  };
}
