/**
 * Minimal JSON path + array-transform helpers for the `data.json.query` tool.
 * Path syntax: dot notation with `[index]` and `*` wildcard
 * (e.g. `items[0].name`, `users.*.email`). Pure + unit-testable.
 */

export function tokenizePath(path: string): string[] {
  const normalized = path
    .trim()
    .replace(/^\$\.?/, '')
    .replace(/\[(\d+|\*)\]/g, '.$1');
  if (normalized === '') return [];
  return normalized.split('.').filter((t) => t.length > 0);
}

export function getPath(root: unknown, path: string): unknown {
  const tokens = tokenizePath(path);
  if (tokens.length === 0) return root;
  let current: unknown[] = [root];
  let wildcarded = false;
  for (const tok of tokens) {
    const next: unknown[] = [];
    for (const node of current) {
      if (node == null) continue;
      if (tok === '*') {
        wildcarded = true;
        if (Array.isArray(node)) next.push(...node);
        else if (typeof node === 'object') next.push(...Object.values(node as object));
      } else if (Array.isArray(node)) {
        const idx = Number(tok);
        if (Number.isInteger(idx)) next.push(node[idx]);
      } else if (typeof node === 'object') {
        next.push((node as Record<string, unknown>)[tok]);
      }
    }
    current = next;
  }
  return wildcarded ? current : current[0];
}

export type JsonFilterOp = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'exists';
export interface JsonFilter {
  readonly field: string;
  readonly op: JsonFilterOp;
  readonly value?: unknown;
}

function fieldMatches(item: unknown, f: JsonFilter): boolean {
  const v =
    item && typeof item === 'object' ? (item as Record<string, unknown>)[f.field] : undefined;
  switch (f.op) {
    case 'exists':
      return v !== undefined;
    case 'eq':
      return v === f.value;
    case 'ne':
      return v !== f.value;
    case 'contains':
      return typeof v === 'string' && v.includes(String(f.value));
    default: {
      const a = Number(v);
      const b = Number(f.value);
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      if (f.op === 'gt') return a > b;
      if (f.op === 'gte') return a >= b;
      if (f.op === 'lt') return a < b;
      return a <= b;
    }
  }
}

export interface JsonArrayTransform {
  readonly where?: JsonFilter[];
  readonly sortBy?: string;
  readonly sortDir?: 'asc' | 'desc';
  readonly pick?: string[];
  readonly limit?: number;
}

export function transformArray(value: unknown, t: JsonArrayTransform): unknown {
  if (!Array.isArray(value)) return value;
  let arr = value as unknown[];

  if (t.where && t.where.length > 0) {
    arr = arr.filter((item) => t.where!.every((f) => fieldMatches(item, f)));
  }

  if (t.sortBy) {
    const key = t.sortBy;
    const dir = t.sortDir === 'desc' ? -1 : 1;
    arr = [...arr].sort((a, b) => {
      const av = (a as Record<string, unknown>)?.[key];
      const bv = (b as Record<string, unknown>)?.[key];
      const an = Number(av);
      const bn = Number(bv);
      if (!Number.isNaN(an) && !Number.isNaN(bn)) return (an - bn) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }

  if (t.pick && t.pick.length > 0) {
    const keys = t.pick;
    arr = arr.map((item) => {
      if (item == null || typeof item !== 'object') return item;
      const out: Record<string, unknown> = {};
      for (const k of keys) out[k] = (item as Record<string, unknown>)[k];
      return out;
    });
  }

  if (t.limit !== undefined) arr = arr.slice(0, t.limit);
  return arr;
}
