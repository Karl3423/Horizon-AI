import { describe, expect, it } from 'vitest';
import { evalCondition, expandMap, substituteDeep } from '../system/workflow-utils.js';

describe('evalCondition', () => {
  it('handles equality and negation', () => {
    expect(evalCondition('a', 'eq', 'a')).toBe(true);
    expect(evalCondition('a', 'ne', 'b')).toBe(true);
  });
  it('handles numeric comparisons', () => {
    expect(evalCondition('5', 'gt', 3)).toBe(true);
    expect(evalCondition(2, 'lte', 2)).toBe(true);
    expect(evalCondition('x', 'gt', 1)).toBe(false);
  });
  it('handles contains, truthy, falsy', () => {
    expect(evalCondition('hello', 'contains', 'ell')).toBe(true);
    expect(evalCondition([1, 2], 'contains', 2)).toBe(true);
    expect(evalCondition(0, 'truthy')).toBe(false);
    expect(evalCondition('', 'falsy')).toBe(true);
  });
});

describe('substituteDeep / expandMap', () => {
  it('preserves type for whole-token strings', () => {
    expect(substituteDeep('{{item}}', { a: 1 }, 0)).toEqual({ a: 1 });
    expect(substituteDeep('{{index}}', null, 3)).toBe(3);
  });
  it('interpolates within strings and nested objects', () => {
    const out = substituteDeep(
      { url: 'https://x.io/{{item.id}}', label: 'row {{index}}' },
      { id: 42 },
      1,
    );
    expect(out).toEqual({ url: 'https://x.io/42', label: 'row 1' });
  });
  it('expands an array of items, preserving value types for whole tokens', () => {
    const inputs = expandMap([{ id: 1 }, { id: 2 }], { q: '{{item.id}}' });
    expect(inputs).toEqual([{ q: 1 }, { q: 2 }]);
  });

  it('interpolates within partial strings as text', () => {
    const inputs = expandMap([{ id: 1 }], { q: 'id={{item.id}}' });
    expect(inputs).toEqual([{ q: 'id=1' }]);
  });
});
