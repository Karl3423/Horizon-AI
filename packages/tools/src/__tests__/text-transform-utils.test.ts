import { describe, expect, it } from 'vitest';
import { convertCase, splitWords, textStats } from '../text/text-transform-utils.js';

describe('splitWords', () => {
  it('splits camelCase and separators', () => {
    expect(splitWords('helloWorld-foo_bar baz')).toEqual(['hello', 'World', 'foo', 'bar', 'baz']);
  });

  it('keeps acronym boundaries sensible', () => {
    expect(splitWords('parseHTMLDocument')).toEqual(['parse', 'HTML', 'Document']);
  });
});

describe('convertCase', () => {
  const input = 'hello world-example';
  it('camel', () => expect(convertCase(input, 'camel')).toBe('helloWorldExample'));
  it('pascal', () => expect(convertCase(input, 'pascal')).toBe('HelloWorldExample'));
  it('snake', () => expect(convertCase(input, 'snake')).toBe('hello_world_example'));
  it('kebab', () => expect(convertCase(input, 'kebab')).toBe('hello-world-example'));
  it('constant', () => expect(convertCase(input, 'constant')).toBe('HELLO_WORLD_EXAMPLE'));
  it('title', () => expect(convertCase(input, 'title')).toBe('Hello World Example'));
  it('sentence', () => expect(convertCase(input, 'sentence')).toBe('Hello world example'));
});

describe('textStats', () => {
  it('counts words, sentences, and paragraphs', () => {
    const text = 'Hello world. This is fine!\n\nA second paragraph here.';
    const s = textStats(text, 100);
    expect(s.words).toBe(9);
    expect(s.sentences).toBe(3);
    expect(s.paragraphs).toBe(2);
    expect(s.readingTimeMinutes).toBeCloseTo(0.09, 2);
  });

  it('handles empty text', () => {
    const s = textStats('');
    expect(s.words).toBe(0);
    expect(s.sentences).toBe(0);
    expect(s.lines).toBe(0);
    expect(s.paragraphs).toBe(0);
  });
});
