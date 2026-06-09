import { describe, expect, it } from 'vitest';
import { generateUuids, uuidV4, uuidV7 } from '../data/uuid-utils.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('has the v4 version and variant nibbles', () => {
    const id = uuidV4();
    expect(id).toMatch(UUID_RE);
    expect(id[14]).toBe('4');
    expect('89ab').toContain(id[19]);
  });
});

describe('uuidV7', () => {
  it('encodes the timestamp and has the v7 version nibble', () => {
    const now = 1700000000000;
    const id = uuidV7(now, new Uint8Array(10).fill(0));
    expect(id).toMatch(UUID_RE);
    expect(id[14]).toBe('7');
    expect('89ab').toContain(id[19]);
    const hexTs = id.replace(/-/g, '').slice(0, 12);
    expect(Number.parseInt(hexTs, 16)).toBe(now);
  });

  it('sorts by creation time', () => {
    const a = uuidV7(1000);
    const b = uuidV7(2000);
    expect(a < b).toBe(true);
  });
});

describe('generateUuids', () => {
  it('produces the requested count of unique ids', () => {
    const ids = generateUuids('v4', 50);
    expect(ids).toHaveLength(50);
    expect(new Set(ids).size).toBe(50);
  });
});
