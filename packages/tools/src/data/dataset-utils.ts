/**
 * Pure, dependency-light tabular-data helpers shared by the Wave-2 data tools
 * (`data.stats`, `data.pivot`, `data.dedupe`, `data.join`, `data.sql.query`).
 *
 * A "dataset" is an array of row objects (`Record<string, unknown>`). CSV input
 * is parsed via the Wave-1 `parseCsv` helper and scalar cells are coerced to
 * numbers/booleans/null so downstream maths and SQL behave sensibly.
 *
 * Everything here is pure and unit-testable without a workspace.
 */
import { parseCsv } from './csv-utils.js';

export type Row = Record<string, unknown>;

/** Coerce a raw CSV string cell into a number/boolean/null where unambiguous. */
export function coerceScalar(raw: string): string | number | boolean | null {
  const s = raw.trim();
  if (s === '') return null;
  if (s === 'null' || s === 'NULL') return null;
  if (s === 'true' || s === 'TRUE') return true;
  if (s === 'false' || s === 'FALSE') return false;
  // Only treat as a number when the whole string is a clean numeric literal.
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

/** Parse CSV text into coerced row objects. */
export function csvToRows(text: string, delimiter = ','): Row[] {
  const { headers, rows } = parseCsv(text, delimiter);
  return rows.map((rec) => {
    const out: Row = {};
    for (const h of headers) out[h] = coerceScalar(rec[h] ?? '');
    return out;
  });
}

/** Normalise an arbitrary JSON value into an array of row objects. */
export function toRows(value: unknown): Row[] {
  if (Array.isArray(value)) {
    return value.map((v) =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : { value: v },
    );
  }
  if (value && typeof value === 'object') return [value as Row];
  return [];
}

/** Stable list of all column names across rows, in first-seen order. */
export function columnsOf(rows: ReadonlyArray<Row>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  return out;
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Quantile (linear interpolation) of an already-sorted ascending numeric array. */
export function quantileSorted(sorted: ReadonlyArray<number>, q: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * frac;
}

export interface ColumnStats {
  readonly column: string;
  readonly count: number;
  readonly numericCount: number;
  readonly nullCount: number;
  readonly distinctCount: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly mean: number | null;
  readonly median: number | null;
  /** Sample standard deviation (n-1). Null when fewer than 2 numeric values. */
  readonly stddev: number | null;
  readonly quantiles: Record<string, number> | null;
}

/**
 * Describe one column across all rows: counts plus numeric summary statistics
 * (min/max/mean/median/sample-stddev and the requested quantiles).
 */
export function describeColumn(
  rows: ReadonlyArray<Row>,
  column: string,
  quantiles: ReadonlyArray<number> = [0.25, 0.5, 0.75],
): ColumnStats {
  let count = 0;
  let nullCount = 0;
  const distinct = new Set<unknown>();
  const nums: number[] = [];
  for (const r of rows) {
    const v = r[column];
    if (v === undefined) continue;
    count += 1;
    distinct.add(v);
    if (v === null) {
      nullCount += 1;
      continue;
    }
    const n = toNumber(v);
    if (n !== null) nums.push(n);
  }

  if (nums.length === 0) {
    return {
      column,
      count,
      numericCount: 0,
      nullCount,
      distinctCount: distinct.size,
      min: null,
      max: null,
      mean: null,
      median: null,
      stddev: null,
      quantiles: null,
    };
  }

  const sorted = [...nums].sort((a, b) => a - b);
  const sum = nums.reduce((a, b) => a + b, 0);
  const mean = sum / nums.length;
  const variance =
    nums.length > 1 ? nums.reduce((a, b) => a + (b - mean) ** 2, 0) / (nums.length - 1) : 0;
  const q: Record<string, number> = {};
  for (const p of quantiles) {
    const val = quantileSorted(sorted, p);
    if (val !== null) q[String(p)] = val;
  }

  return {
    column,
    count,
    numericCount: nums.length,
    nullCount,
    distinctCount: distinct.size,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    mean,
    median: quantileSorted(sorted, 0.5),
    stddev: nums.length > 1 ? Math.sqrt(variance) : null,
    quantiles: q,
  };
}

export function describe(
  rows: ReadonlyArray<Row>,
  columns?: ReadonlyArray<string>,
  quantiles?: ReadonlyArray<number>,
): ColumnStats[] {
  const cols = columns && columns.length > 0 ? columns : columnsOf(rows);
  return cols.map((c) => describeColumn(rows, c, quantiles));
}

// ---------------------------------------------------------------------------
// Aggregation helpers (shared by pivot)
// ---------------------------------------------------------------------------

export type AggOp = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'first';

export function aggregate(values: ReadonlyArray<unknown>, op: AggOp): number | string | null {
  if (op === 'count') return values.length;
  if (op === 'first') return values.length > 0 ? (values[0] as string | number | null) : null;
  const nums = values.map(toNumber).filter((n): n is number => n !== null);
  if (nums.length === 0) return null;
  if (op === 'sum') return nums.reduce((a, b) => a + b, 0);
  if (op === 'avg') return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (op === 'min') return Math.min(...nums);
  return Math.max(...nums);
}

export interface PivotSpec {
  readonly index: ReadonlyArray<string>;
  readonly columns?: string;
  readonly valueField?: string;
  readonly agg: AggOp;
}

export interface PivotResult {
  readonly headers: string[];
  readonly rows: Row[];
}

/**
 * Group-by pivot. Rows are grouped by the `index` columns. When `columns` is
 * set, distinct values of that field become output columns (spread/wide form);
 * otherwise a single aggregated `value` column is produced (long form).
 */
export function pivot(rows: ReadonlyArray<Row>, spec: PivotSpec): PivotResult {
  const keyOf = (r: Row): string => spec.index.map((c) => String(r[c] ?? '')).join('\u0001');

  // Preserve first-seen ordering of groups and pivot columns.
  const groupOrder: string[] = [];
  const groups = new Map<string, { keyVals: Row; buckets: Map<string, unknown[]> }>();
  const colOrder: string[] = [];
  const colSeen = new Set<string>();

  for (const r of rows) {
    const gk = keyOf(r);
    let g = groups.get(gk);
    if (!g) {
      const keyVals: Row = {};
      for (const c of spec.index) keyVals[c] = r[c] ?? null;
      g = { keyVals, buckets: new Map() };
      groups.set(gk, g);
      groupOrder.push(gk);
    }
    const col = spec.columns ? String(r[spec.columns] ?? '') : '__value__';
    if (!colSeen.has(col)) {
      colSeen.add(col);
      colOrder.push(col);
    }
    const v = spec.valueField ? r[spec.valueField] : 1;
    const bucket = g.buckets.get(col);
    if (bucket) bucket.push(v);
    else g.buckets.set(col, [v]);
  }

  const valueHeaders = spec.columns ? colOrder : ['value'];
  const headers = [...spec.index, ...valueHeaders];
  const outRows: Row[] = [];
  for (const gk of groupOrder) {
    const g = groups.get(gk)!;
    const row: Row = { ...g.keyVals };
    if (spec.columns) {
      for (const col of colOrder) {
        const bucket = g.buckets.get(col);
        row[col] = bucket ? aggregate(bucket, spec.agg) : null;
      }
    } else {
      const bucket = g.buckets.get('__value__') ?? [];
      row.value = aggregate(bucket, spec.agg);
    }
    outRows.push(row);
  }
  return { headers, rows: outRows };
}

// ---------------------------------------------------------------------------
// Dedupe
// ---------------------------------------------------------------------------

export interface DedupeResult {
  readonly rows: Row[];
  readonly removed: number;
}

/** Drop duplicate rows. When `keys` is given, uniqueness is keyed by those
 * fields; otherwise the full row (stable JSON) is used. Keeps first occurrence. */
export function dedupe(rows: ReadonlyArray<Row>, keys?: ReadonlyArray<string>): DedupeResult {
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const r of rows) {
    const sig =
      keys && keys.length > 0 ? JSON.stringify(keys.map((k) => r[k] ?? null)) : stableSignature(r);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(r);
  }
  return { rows: out, removed: rows.length - out.length };
}

function stableSignature(r: Row): string {
  const keys = Object.keys(r).sort();
  return JSON.stringify(keys.map((k) => [k, r[k] ?? null]));
}

// ---------------------------------------------------------------------------
// Join
// ---------------------------------------------------------------------------

export type JoinType = 'inner' | 'left' | 'right' | 'outer';

export interface JoinSpec {
  readonly leftOn: ReadonlyArray<string>;
  readonly rightOn: ReadonlyArray<string>;
  readonly type: JoinType;
  /** Suffix added to right-side columns that collide with left-side names. */
  readonly rightSuffix: string;
}

export interface JoinResult {
  readonly rows: Row[];
  readonly matched: number;
  readonly leftUnmatched: number;
  readonly rightUnmatched: number;
}

export function joinRows(
  left: ReadonlyArray<Row>,
  right: ReadonlyArray<Row>,
  spec: JoinSpec,
): JoinResult {
  if (spec.leftOn.length !== spec.rightOn.length || spec.leftOn.length === 0) {
    throw new Error('`leftOn` and `rightOn` must be non-empty and of equal length.');
  }
  const keyOf = (r: Row, cols: ReadonlyArray<string>): string =>
    JSON.stringify(cols.map((c) => normalizeKey(r[c])));

  const rightIndex = new Map<string, Row[]>();
  for (const r of right) {
    const k = keyOf(r, spec.rightOn);
    const bucket = rightIndex.get(k);
    if (bucket) bucket.push(r);
    else rightIndex.set(k, [r]);
  }

  const leftCols = columnsOf(left);
  const leftColSet = new Set(leftCols);
  // Right-side key columns that share their name with the aligned left key are
  // redundant (same value) and dropped, mirroring a SQL `USING`/shared-key join.
  const sharedKeyDrop = new Set<string>();
  spec.leftOn.forEach((lc, i) => {
    if (lc === spec.rightOn[i]) sharedKeyDrop.add(spec.rightOn[i]!);
  });
  const mergeRight = (base: Row, r: Row): Row => {
    const out: Row = { ...base };
    for (const [k, v] of Object.entries(r)) {
      if (sharedKeyDrop.has(k)) continue;
      out[leftColSet.has(k) ? `${k}${spec.rightSuffix}` : k] = v;
    }
    return out;
  };

  const out: Row[] = [];
  let matched = 0;
  let leftUnmatched = 0;
  const usedRightKeys = new Set<string>();
  const matchedRightRows = new Set<Row>();

  for (const l of left) {
    const k = keyOf(l, spec.leftOn);
    const partners = rightIndex.get(k);
    if (partners && partners.length > 0) {
      usedRightKeys.add(k);
      for (const r of partners) {
        matched += 1;
        matchedRightRows.add(r);
        out.push(mergeRight(l, r));
      }
    } else {
      leftUnmatched += 1;
      if (spec.type === 'left' || spec.type === 'outer') out.push({ ...l });
    }
  }

  let rightUnmatched = 0;
  for (const r of right) {
    if (matchedRightRows.has(r)) continue;
    rightUnmatched += 1;
    if (spec.type === 'right' || spec.type === 'outer') {
      // Right-only row: surface shared keys under the left-side name so columns
      // line up with matched rows, then add the remaining right columns.
      const out2: Row = {};
      spec.leftOn.forEach((lc, i) => {
        const rc = spec.rightOn[i]!;
        if (sharedKeyDrop.has(rc)) out2[lc] = r[rc];
      });
      for (const [k, v] of Object.entries(r)) {
        if (sharedKeyDrop.has(k)) continue;
        out2[leftColSet.has(k) ? `${k}${spec.rightSuffix}` : k] = v;
      }
      out.push(out2);
    }
  }

  return { rows: out, matched, leftUnmatched, rightUnmatched };
}

function normalizeKey(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v;
  return String(v);
}
