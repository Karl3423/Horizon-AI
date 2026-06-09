import { describe, expect, it } from 'vitest';
import { getPath, tokenizePath, transformArray } from '../data/json-utils.js';

describe('tokenizePath', () => {
  it('splits dot and bracket notation', () => {
    expect(tokenizePath('items[0].name')).toEqual(['items', '0', 'name']);
    expect(tokenizePath('$.users.*.email')).toEqual(['users', '*', 'email']);
    expect(tokenizePath('$')).toEqual([]);
  });
});

describe('getPath', () => {
  const doc = {
    users: [
      { name: 'a', email: 'a@x.io', age: 30 },
      { name: 'b', email: 'b@x.io', age: 20 },
    ],
  };
  it('resolves index paths', () => {
    expect(getPath(doc, 'users[0].name')).toBe('a');
  });
  it('resolves wildcards to arrays', () => {
    expect(getPath(doc, 'users.*.email')).toEqual(['a@x.io', 'b@x.io']);
  });
  it('returns root for $', () => {
    expect(getPath(doc, '$')).toBe(doc);
  });
});

describe('transformArray', () => {
  const arr = [
    { name: 'a', age: 30 },
    { name: 'b', age: 20 },
    { name: 'c', age: 40 },
  ];
  it('filters, sorts, picks, limits', () => {
    const out = transformArray(arr, {
      where: [{ field: 'age', op: 'gte', value: 25 }],
      sortBy: 'age',
      sortDir: 'asc',
      pick: ['name'],
      limit: 1,
    });
    expect(out).toEqual([{ name: 'a' }]);
  });
  it('passes through non-arrays', () => {
    expect(transformArray({ x: 1 }, { limit: 5 })).toEqual({ x: 1 });
  });
});
