import { describe, expect, it } from 'vitest';
import { extractMatches, splitSentences, summarizeExtractive } from '../text/text-utils.js';

describe('extractMatches', () => {
  it('extracts global matches with capture groups', () => {
    const matches = extractMatches('a1 b2 c3', '([a-z])(\\d)');
    expect(matches).toHaveLength(3);
    expect(matches[0]?.match).toBe('a1');
    expect(matches[0]?.groups).toEqual(['a', '1']);
    expect(matches[0]?.index).toBe(0);
  });

  it('supports named groups', () => {
    const matches = extractMatches('2024-01-02', '(?<y>\\d{4})-(?<m>\\d{2})');
    expect(matches[0]?.named).toEqual({ y: '2024', m: '01' });
  });

  it('does not loop forever on zero-width matches', () => {
    const matches = extractMatches('abc', 'x*', '', 10);
    expect(matches.length).toBeLessThanOrEqual(10);
  });

  it('throws on an invalid pattern', () => {
    expect(() => extractMatches('x', '(')).toThrow(/Invalid regular expression/);
  });
});

describe('splitSentences', () => {
  it('splits on sentence terminators', () => {
    expect(splitSentences('Hello world. How are you? Fine!')).toEqual([
      'Hello world.',
      'How are you?',
      'Fine!',
    ]);
  });
});

describe('summarizeExtractive', () => {
  it('returns all sentences when fewer than the limit', () => {
    const out = summarizeExtractive('One. Two.', 3);
    expect(out.totalSentences).toBe(2);
    expect(out.sentences).toHaveLength(2);
  });

  it('selects the most salient sentences in original order', () => {
    const text =
      'Climate change affects oceans. Oceans absorb carbon dioxide. ' +
      'The weather today is nice. Carbon dioxide warms the oceans and climate.';
    const out = summarizeExtractive(text, 2);
    expect(out.totalSentences).toBe(4);
    expect(out.sentences).toHaveLength(2);
    // The unrelated "nice weather" sentence should not be the top pick.
    expect(out.summary).not.toContain('nice');
  });
});
