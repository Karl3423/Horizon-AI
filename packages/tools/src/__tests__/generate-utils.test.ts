import { describe, expect, it } from 'vitest';
import { generateLorem, generatePassword, slugify } from '../generate/generate-utils.js';

describe('generatePassword', () => {
  it('honors length and enabled classes', () => {
    const pw = generatePassword({
      length: 24,
      lowercase: true,
      uppercase: true,
      digits: true,
      symbols: true,
    });
    expect(pw).toHaveLength(24);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[0-9]/.test(pw)).toBe(true);
  });

  it('excludes ambiguous characters when asked', () => {
    for (let i = 0; i < 20; i++) {
      const pw = generatePassword({ length: 40, excludeAmbiguous: true });
      expect(/[lI1O0o]/.test(pw)).toBe(false);
    }
  });

  it('throws when no class is enabled', () => {
    expect(() =>
      generatePassword({
        length: 10,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false,
      }),
    ).toThrow(/at least one/i);
  });
});

describe('slugify', () => {
  it('transliterates diacritics and joins with separator', () => {
    expect(slugify('Crème Brûlée à la Mode')).toBe('creme-brulee-a-la-mode');
    expect(slugify('Größe')).toBe('grosse');
  });

  it('supports custom separator and maxLength', () => {
    expect(slugify('Hello World Again', { separator: '_', maxLength: 11 })).toBe('hello_world');
  });
});

describe('generateLorem', () => {
  it('is deterministic for a given seed', () => {
    expect(generateLorem({ units: 'words', count: 5, seed: 7 })).toBe(
      generateLorem({ units: 'words', count: 5, seed: 7 }),
    );
  });

  it('produces the requested number of words', () => {
    const text = generateLorem({ units: 'words', count: 8, seed: 1 });
    expect(text.split(' ')).toHaveLength(8);
  });

  it('produces the requested number of paragraphs', () => {
    const text = generateLorem({ units: 'paragraphs', count: 3, seed: 1 });
    expect(text.split('\n\n')).toHaveLength(3);
  });
});
