import { describe, expect, it } from 'vitest';
import { diffLines, diffStats, unifiedDiff } from '../text/diff-utils.js';

describe('diffLines', () => {
  it('detects insertions and deletions via LCS', () => {
    const ops = diffLines(['a', 'b', 'c'], ['a', 'x', 'c']);
    expect(ops.map((o) => o.kind)).toContain('del');
    expect(ops.map((o) => o.kind)).toContain('ins');
    expect(ops.filter((o) => o.kind === 'eq').map((o) => o.line)).toEqual(['a', 'c']);
  });
});

describe('unifiedDiff', () => {
  it('returns empty string for identical inputs', () => {
    expect(unifiedDiff('same\ntext', 'same\ntext')).toBe('');
  });

  it('produces a unified diff with headers and hunk markers', () => {
    const diff = unifiedDiff('line1\nline2\nline3', 'line1\nCHANGED\nline3', {
      fromFile: 'old.txt',
      toFile: 'new.txt',
      context: 1,
    });
    expect(diff).toContain('--- old.txt');
    expect(diff).toContain('+++ new.txt');
    expect(diff).toContain('@@');
    expect(diff).toContain('-line2');
    expect(diff).toContain('+CHANGED');
    expect(diff).toContain(' line1');
  });

  it('handles pure additions', () => {
    const diff = unifiedDiff('a', 'a\nb');
    expect(diff).toContain('+b');
  });
});

describe('diffStats', () => {
  it('counts added/removed/unchanged lines', () => {
    const stats = diffStats('a\nb\nc', 'a\nx\nc\nd');
    expect(stats.unchanged).toBe(2);
    expect(stats.removed).toBe(1);
    expect(stats.added).toBe(2);
  });
});
