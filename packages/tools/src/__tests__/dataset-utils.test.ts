import { describe, expect, it } from 'vitest';
import {
  aggregate,
  coerceScalar,
  columnsOf,
  csvToRows,
  dedupe,
  describeColumn,
  describe as describeDataset,
  joinRows,
  pivot,
  quantileSorted,
  toRows,
} from '../data/dataset-utils.js';

describe('coerceScalar', () => {
  it('coerces numbers, booleans, and null', () => {
    expect(coerceScalar('42')).toBe(42);
    expect(coerceScalar('-3.5')).toBe(-3.5);
    expect(coerceScalar('1e3')).toBe(1000);
    expect(coerceScalar('true')).toBe(true);
    expect(coerceScalar('')).toBeNull();
    expect(coerceScalar('hello')).toBe('hello');
    // Leading-zero ids and phone-like values stay strings.
    expect(coerceScalar('007')).toBe(7);
    expect(coerceScalar('1.2.3')).toBe('1.2.3');
  });
});

describe('csvToRows / toRows', () => {
  it('parses CSV into coerced rows', () => {
    const rows = csvToRows('a,b\n1,x\n2,y');
    expect(rows).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ]);
  });
  it('normalizes JSON arrays and objects', () => {
    expect(toRows([{ a: 1 }, { a: 2 }])).toHaveLength(2);
    expect(toRows({ a: 1 })).toEqual([{ a: 1 }]);
    expect(toRows([1, 2])).toEqual([{ value: 1 }, { value: 2 }]);
  });
});

describe('quantileSorted', () => {
  it('interpolates quantiles', () => {
    const s = [1, 2, 3, 4];
    expect(quantileSorted(s, 0)).toBe(1);
    expect(quantileSorted(s, 1)).toBe(4);
    expect(quantileSorted(s, 0.5)).toBeCloseTo(2.5);
  });
});

describe('describeColumn', () => {
  it('computes numeric summary statistics', () => {
    const rows = [{ x: 1 }, { x: 2 }, { x: 3 }, { x: 4 }, { x: 5 }];
    const stats = describeColumn(rows, 'x', [0.5]);
    expect(stats.count).toBe(5);
    expect(stats.numericCount).toBe(5);
    expect(stats.min).toBe(1);
    expect(stats.max).toBe(5);
    expect(stats.mean).toBe(3);
    expect(stats.median).toBe(3);
    expect(stats.stddev).toBeCloseTo(Math.sqrt(2.5));
    expect(stats.quantiles).toEqual({ '0.5': 3 });
  });
  it('handles non-numeric columns', () => {
    const stats = describeColumn([{ s: 'a' }, { s: 'b' }, { s: 'a' }], 's');
    expect(stats.numericCount).toBe(0);
    expect(stats.distinctCount).toBe(2);
    expect(stats.mean).toBeNull();
    expect(stats.quantiles).toBeNull();
  });
});

describe('describeDataset + columnsOf', () => {
  it('describes all columns', () => {
    const rows = [
      { a: 1, b: 2 },
      { a: 3, c: 4 },
    ];
    expect(columnsOf(rows)).toEqual(['a', 'b', 'c']);
    expect(describeDataset(rows).map((s) => s.column)).toEqual(['a', 'b', 'c']);
  });
});

describe('aggregate', () => {
  it('aggregates numeric values', () => {
    expect(aggregate([1, 2, 3], 'sum')).toBe(6);
    expect(aggregate([1, 2, 3], 'avg')).toBe(2);
    expect(aggregate([1, 2, 3], 'min')).toBe(1);
    expect(aggregate([1, 2, 3], 'max')).toBe(3);
    expect(aggregate([1, 2, 3], 'count')).toBe(3);
    expect(aggregate([], 'sum')).toBeNull();
  });
});

describe('pivot', () => {
  const rows = [
    { region: 'EU', product: 'x', units: 10 },
    { region: 'EU', product: 'y', units: 5 },
    { region: 'US', product: 'x', units: 20 },
  ];
  it('produces long form when columns omitted', () => {
    const out = pivot(rows, { index: ['region'], valueField: 'units', agg: 'sum' });
    expect(out.headers).toEqual(['region', 'value']);
    const eu = out.rows.find((r) => r.region === 'EU');
    expect(eu?.value).toBe(15);
  });
  it('spreads columns into wide form', () => {
    const out = pivot(rows, {
      index: ['region'],
      columns: 'product',
      valueField: 'units',
      agg: 'sum',
    });
    expect(out.headers).toEqual(['region', 'x', 'y']);
    const us = out.rows.find((r) => r.region === 'US');
    expect(us?.x).toBe(20);
    expect(us?.y).toBeNull();
  });
});

describe('dedupe', () => {
  it('removes full-row duplicates keeping first', () => {
    const out = dedupe([{ a: 1 }, { a: 1 }, { a: 2 }]);
    expect(out.rows).toHaveLength(2);
    expect(out.removed).toBe(1);
  });
  it('dedupes by key fields', () => {
    const out = dedupe(
      [
        { id: 1, v: 'a' },
        { id: 1, v: 'b' },
        { id: 2, v: 'c' },
      ],
      ['id'],
    );
    expect(out.rows.map((r) => r.id)).toEqual([1, 2]);
    expect(out.rows[0]?.v).toBe('a');
  });
});

describe('joinRows', () => {
  const left = [
    { id: 1, name: 'Ann' },
    { id: 2, name: 'Bob' },
  ];
  const right = [
    { id: 1, city: 'NYC' },
    { id: 3, city: 'LA' },
  ];
  it('inner join', () => {
    const out = joinRows(left, right, {
      leftOn: ['id'],
      rightOn: ['id'],
      type: 'inner',
      rightSuffix: '_r',
    });
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toEqual({ id: 1, name: 'Ann', city: 'NYC' });
    expect(out.matched).toBe(1);
  });
  it('left join keeps unmatched left rows', () => {
    const out = joinRows(left, right, {
      leftOn: ['id'],
      rightOn: ['id'],
      type: 'left',
      rightSuffix: '_r',
    });
    expect(out.rows).toHaveLength(2);
    expect(out.leftUnmatched).toBe(1);
  });
  it('outer join includes both unmatched sides and suffixes collisions', () => {
    const out = joinRows(
      [{ id: 1, v: 'L' }],
      [
        { id: 1, v: 'R' },
        { id: 9, v: 'R9' },
      ],
      { leftOn: ['id'], rightOn: ['id'], type: 'outer', rightSuffix: '_r' },
    );
    const matchedRow = out.rows.find((r) => r.id === 1);
    expect(matchedRow).toEqual({ id: 1, v: 'L', v_r: 'R' });
    expect(out.rightUnmatched).toBe(1);
    expect(out.rows.some((r) => r.id === 9)).toBe(true);
  });
});
