import { describe, expect, it } from 'vitest';
import { parseCsv, transformCsv } from '../data/csv-utils.js';

describe('parseCsv', () => {
  it('parses headers and rows with quotes and embedded commas', () => {
    const { headers, rows } = parseCsv(
      'name,age,note\n"Doe, John",30,"a ""quoted"" note"\nJane,25,ok',
    );
    expect(headers).toEqual(['name', 'age', 'note']);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({ name: 'Doe, John', age: '30', note: 'a "quoted" note' });
    expect(rows[1]?.name).toBe('Jane');
  });

  it('supports a custom delimiter and trailing newline', () => {
    const { rows } = parseCsv('a;b\n1;2\n', ';');
    expect(rows).toEqual([{ a: '1', b: '2' }]);
  });
});

describe('transformCsv', () => {
  const rows = [
    { region: 'EU', product: 'x', units: '10' },
    { region: 'EU', product: 'y', units: '5' },
    { region: 'US', product: 'x', units: '20' },
  ];

  it('filters with where clauses', () => {
    const out = transformCsv(rows, { where: [{ column: 'region', op: 'eq', value: 'EU' }] });
    expect(out.rows).toHaveLength(2);
  });

  it('filters numerically', () => {
    const out = transformCsv(rows, { where: [{ column: 'units', op: 'gte', value: 10 }] });
    expect(out.rows.map((r) => r.product)).toEqual(['x', 'x']);
  });

  it('selects columns and sorts', () => {
    const out = transformCsv(rows, {
      select: ['product', 'units'],
      sortBy: 'units',
      sortDir: 'desc',
    });
    expect(out.headers).toEqual(['product', 'units']);
    expect(out.rows[0]?.units).toBe('20');
  });

  it('aggregates with group-by', () => {
    const out = transformCsv(rows, {
      groupBy: ['region'],
      metrics: [
        { op: 'sum', column: 'units', as: 'total' },
        { op: 'count', as: 'n' },
      ],
    });
    const eu = out.rows.find((r) => r.region === 'EU');
    expect(eu?.total).toBe('15');
    expect(eu?.n).toBe('2');
  });

  it('applies limit', () => {
    expect(transformCsv(rows, { limit: 1 }).rows).toHaveLength(1);
  });
});
