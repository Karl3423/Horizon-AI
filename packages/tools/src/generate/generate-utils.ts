/**
 * Pure generators for `generate.password`, `generate.lorem`, and
 * `generate.slug`. Password generation uses the Node CSPRNG; lorem/slug are
 * deterministic and seedable for testing. No external dependencies.
 */
import { randomInt } from 'node:crypto';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?';
const AMBIGUOUS = new Set(['l', 'I', '1', 'O', '0', 'o']);

export interface PasswordOptions {
  length: number;
  lowercase?: boolean;
  uppercase?: boolean;
  digits?: boolean;
  symbols?: boolean;
  excludeAmbiguous?: boolean;
}

export function generatePassword(opts: PasswordOptions): string {
  const useLower = opts.lowercase ?? true;
  const useUpper = opts.uppercase ?? true;
  const useDigits = opts.digits ?? true;
  const useSymbols = opts.symbols ?? false;

  const classes: string[] = [];
  if (useLower) classes.push(LOWER);
  if (useUpper) classes.push(UPPER);
  if (useDigits) classes.push(DIGITS);
  if (useSymbols) classes.push(SYMBOLS);
  if (classes.length === 0) throw new Error('At least one character class must be enabled.');

  const filtered = classes.map((c) =>
    opts.excludeAmbiguous ? [...c].filter((ch) => !AMBIGUOUS.has(ch)).join('') : c,
  );
  if (opts.length < filtered.length) {
    throw new Error(
      `Length ${opts.length} is too short to include all ${filtered.length} character classes.`,
    );
  }

  const pick = (pool: string): string => {
    const ch = pool[randomInt(pool.length)];
    return ch ?? '';
  };

  const chars: string[] = filtered.map((pool) => pick(pool));
  const all = filtered.join('');
  for (let i = chars.length; i < opts.length; i++) chars.push(pick(all));

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i] as string;
    chars[i] = chars[j] as string;
    chars[j] = tmp;
  }
  return chars.join('');
}

export interface SlugOptions {
  separator?: string;
  lowercase?: boolean;
  maxLength?: number;
}

export function slugify(input: string, opts: SlugOptions = {}): string {
  const sep = opts.separator ?? '-';
  const lower = opts.lowercase ?? true;
  // biome-ignore lint/suspicious/noMisleadingCharacterClass: intentional removal of combining diacritics after NFKD normalization
  let s = input.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[ß]/g, 'ss').replace(/[æ]/gi, 'ae').replace(/[ø]/gi, 'o');
  if (lower) s = s.toLowerCase();
  s = s.replace(/[^a-zA-Z0-9]+/g, sep);
  const escaped = sep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (sep) s = s.replace(new RegExp(`^${escaped}+|${escaped}+$`, 'g'), '');
  if (opts.maxLength && s.length > opts.maxLength) {
    s = s.slice(0, opts.maxLength);
    if (sep) s = s.replace(new RegExp(`${escaped}+$`), '');
  }
  return s;
}

const LOREM_WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut ' +
  'labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris ' +
  'nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse ' +
  'cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui ' +
  'officia deserunt mollit anim id est laborum'
).split(' ');

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export interface LoremOptions {
  units: 'words' | 'sentences' | 'paragraphs';
  count: number;
  seed?: number;
}

function sentence(rng: () => number): string {
  const n = 6 + Math.floor(rng() * 10);
  const words: string[] = [];
  for (let i = 0; i < n; i++) {
    const w = LOREM_WORDS[Math.floor(rng() * LOREM_WORDS.length)] ?? 'lorem';
    words.push(w);
  }
  const first = words[0] as string;
  words[0] = first.charAt(0).toUpperCase() + first.slice(1);
  return `${words.join(' ')}.`;
}

export function generateLorem(opts: LoremOptions): string {
  const rng = makeRng(opts.seed ?? 42);
  if (opts.units === 'words') {
    const words: string[] = [];
    for (let i = 0; i < opts.count; i++) {
      words.push(LOREM_WORDS[Math.floor(rng() * LOREM_WORDS.length)] ?? 'lorem');
    }
    return words.join(' ');
  }
  if (opts.units === 'sentences') {
    const out: string[] = [];
    for (let i = 0; i < opts.count; i++) out.push(sentence(rng));
    return out.join(' ');
  }
  const paragraphs: string[] = [];
  for (let p = 0; p < opts.count; p++) {
    const n = 3 + Math.floor(rng() * 4);
    const sentences: string[] = [];
    for (let i = 0; i < n; i++) sentences.push(sentence(rng));
    paragraphs.push(sentences.join(' '));
  }
  return paragraphs.join('\n\n');
}
