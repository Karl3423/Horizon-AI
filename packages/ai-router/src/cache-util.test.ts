import { describe, expect, it } from 'vitest';
import { LruTtlCache, stableHash, stableStringify } from './cache-util.js';

describe('stableStringify / stableHash', () => {
  it('is insensitive to object key order', () => {
    expect(stableStringify({ a: 1, b: 2 })).toBe(stableStringify({ b: 2, a: 1 }));
    expect(stableHash({ a: 1, b: 2 })).toBe(stableHash({ b: 2, a: 1 }));
  });

  it('preserves array order (semantically significant)', () => {
    expect(stableHash([1, 2, 3])).not.toBe(stableHash([3, 2, 1]));
  });

  it('distinguishes different values', () => {
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });

  it('handles nested structures and null', () => {
    expect(stableStringify({ x: { y: [1, null, 'z'] } })).toBe('{"x":{"y":[1,null,"z"]}}');
  });
});

describe('LruTtlCache', () => {
  it('stores and retrieves values', () => {
    const c = new LruTtlCache<number>();
    c.set('a', 1);
    expect(c.get('a')).toBe(1);
    expect(c.get('missing')).toBeUndefined();
  });

  it('evicts the least-recently-used entry past capacity', () => {
    const c = new LruTtlCache<number>({ maxEntries: 2 });
    c.set('a', 1);
    c.set('b', 2);
    // Touch 'a' so 'b' becomes the LRU victim.
    expect(c.get('a')).toBe(1);
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.get('c')).toBe(3);
  });

  it('expires entries after the TTL', async () => {
    const c = new LruTtlCache<number>({ ttlMs: 10 });
    c.set('a', 1);
    expect(c.get('a')).toBe(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(c.get('a')).toBeUndefined();
  });
});
