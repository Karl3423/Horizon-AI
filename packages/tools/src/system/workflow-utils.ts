/**
 * Pure helpers for the workflow primitive tools (`system.branch`,
 * `system.map`). Kept dependency-free and unit-testable.
 */

export type ConditionOp =
  | 'eq'
  | 'ne'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'truthy'
  | 'falsy';

export function evalCondition(left: unknown, op: ConditionOp, right?: unknown): boolean {
  switch (op) {
    case 'truthy':
      return Boolean(left);
    case 'falsy':
      return !left;
    case 'eq':
      return left === right;
    case 'ne':
      return left !== right;
    case 'contains':
      if (typeof left === 'string') return left.includes(String(right));
      if (Array.isArray(left)) return left.includes(right);
      return false;
    default: {
      const a = Number(left);
      const b = Number(right);
      if (Number.isNaN(a) || Number.isNaN(b)) return false;
      if (op === 'gt') return a > b;
      if (op === 'gte') return a >= b;
      if (op === 'lt') return a < b;
      return a <= b;
    }
  }
}

const TOKEN = /\{\{\s*([\w.$[\]]+)\s*\}\}/g;

function resolveToken(token: string, item: unknown, index: number): unknown {
  if (token === 'index') return index;
  if (token === 'item') return item;
  if (token.startsWith('item.')) {
    let cur: unknown = item;
    for (const part of token.slice(5).split('.')) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = (cur as Record<string, unknown>)[part];
    }
    return cur;
  }
  return undefined;
}

/** Deep-substitute `{{item}}`/`{{item.field}}`/`{{index}}` into a template. */
export function substituteDeep(template: unknown, item: unknown, index: number): unknown {
  if (typeof template === 'string') {
    // Whole-string single token → preserve the original value type.
    const whole = /^\{\{\s*([\w.$[\]]+)\s*\}\}$/.exec(template);
    if (whole?.[1]) return resolveToken(whole[1], item, index);
    return template.replace(TOKEN, (_m, t: string) => {
      const v = resolveToken(t, item, index);
      return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    });
  }
  if (Array.isArray(template)) return template.map((t) => substituteDeep(t, item, index));
  if (template && typeof template === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(template)) out[k] = substituteDeep(v, item, index);
    return out;
  }
  return template;
}

export function expandMap(items: ReadonlyArray<unknown>, template: unknown): unknown[] {
  return items.map((item, i) => substituteDeep(template, item, i));
}
