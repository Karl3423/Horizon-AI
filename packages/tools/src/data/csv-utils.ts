/**
 * Tiny RFC-4180-ish CSV parser + an in-memory transform engine shared by the
 * `data.csv.transform` tool. Pure functions only so they are unit-testable
 * without a workspace.
 */

export type CsvCell = string;
export type CsvRecord = Record<string, CsvCell>;

export function parseCsv(text: string, delimiter = ','): { headers: string[]; rows: CsvRecord[] } {
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;
  const src = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const headerRow = rows.shift() ?? [];
  const headers = headerRow.map((h) => h.trim());
  const records: CsvRecord[] = rows
    .filter((r) => !(r.length === 1 && r[0] === ''))
    .map((r) => {
      const rec: CsvRecord = {};
      headers.forEach((h, idx) => {
        rec[h] = r[idx] ?? '';
      });
      return rec;
    });
  return { headers, rows: records };
}

export type FilterOp = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'startsWith';
export interface FilterClause {
  readonly column: string;
  readonly op: FilterOp;
  readonly value: string | number;
}
export type AggOp = 'sum' | 'avg' | 'min' | 'max' | 'count';
export interface AggMetric {
  readonly column?: string;
  readonly op: AggOp;
  readonly as: string;
}
export interface CsvTransform {
  readonly select?: string[];
  readonly where?: FilterClause[];
  readonly sortBy?: string;
  readonly sortDir?: 'asc' | 'desc';
  readonly limit?: number;
  readonly groupBy?: string[];
  readonly metrics?: AggMetric[];
}

function asNumber(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
}

function matches(rec: CsvRecord, clause: FilterClause): boolean {
  const raw = rec[clause.column] ?? '';
  const { op, value } = clause;
  if (op === 'contains') return raw.includes(String(value));
  if (op === 'startsWith') return raw.startsWith(String(value));
  if (op === 'eq') return raw === String(value);
  if (op === 'ne') return raw !== String(value);
  const a = asNumber(raw);
  const b = typeof value === 'number' ? value : asNumber(value);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  if (op === 'gt') return a > b;
  if (op === 'gte') return a >= b;
  if (op === 'lt') return a < b;
  return a <= b;
}

function aggregate(rows: CsvRecord[], groupBy: string[], metrics: AggMetric[]): CsvRecord[] {
  const groups = new Map<string, CsvRecord[]>();
  for (const rec of rows) {
    const key = groupBy.map((g) => rec[g] ?? '').join('\u0001');
    const bucket = groups.get(key);
    if (bucket) bucket.push(rec);
    else groups.set(key, [rec]);
  }
  const out: CsvRecord[] = [];
  for (const bucket of groups.values()) {
    const rec: CsvRecord = {};
    const first = bucket[0]!;
    for (const g of groupBy) rec[g] = first[g] ?? '';
    for (const m of metrics) {
      if (m.op === 'count') {
        rec[m.as] = String(bucket.length);
        continue;
      }
      const nums = bucket
        .map((r) => asNumber(r[m.column ?? ''] ?? ''))
        .filter((n) => !Number.isNaN(n));
      let val = 0;
      if (nums.length > 0) {
        if (m.op === 'sum') val = nums.reduce((a, b) => a + b, 0);
        else if (m.op === 'avg') val = nums.reduce((a, b) => a + b, 0) / nums.length;
        else if (m.op === 'min') val = Math.min(...nums);
        else if (m.op === 'max') val = Math.max(...nums);
      }
      rec[m.as] = String(val);
    }
    out.push(rec);
  }
  return out;
}

export function transformCsv(
  rows: CsvRecord[],
  t: CsvTransform,
): { headers: string[]; rows: CsvRecord[] } {
  let out = rows;

  if (t.where && t.where.length > 0) {
    out = out.filter((rec) => t.where!.every((c) => matches(rec, c)));
  }

  if (t.groupBy && t.groupBy.length > 0) {
    out = aggregate(out, t.groupBy, t.metrics ?? []);
  }

  if (t.sortBy) {
    const col = t.sortBy;
    const dir = t.sortDir === 'desc' ? -1 : 1;
    out = [...out].sort((a, b) => {
      const av = a[col] ?? '';
      const bv = b[col] ?? '';
      const an = asNumber(av);
      const bn = asNumber(bv);
      if (!Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * dir;
      return av.localeCompare(bv) * dir;
    });
  }

  if (t.select && t.select.length > 0) {
    const cols = t.select;
    out = out.map((rec) => {
      const next: CsvRecord = {};
      for (const c of cols) next[c] = rec[c] ?? '';
      return next;
    });
  }

  if (t.limit !== undefined) out = out.slice(0, t.limit);

  const headers = out.length > 0 ? Object.keys(out[0]!) : (t.select ?? []);
  return { headers, rows: out };
}
