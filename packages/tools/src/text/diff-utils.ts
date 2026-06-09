/**
 * Pure line-based diff utilities for the `text.diff` tool. Produces a standard
 * unified-diff string via an LCS (longest-common-subsequence) backtrace. No
 * dependencies so it is fully unit-testable.
 */

export type DiffOpKind = 'eq' | 'del' | 'ins';

export interface DiffOp {
  readonly kind: DiffOpKind;
  readonly line: string;
}

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (normalized === '') return [];
  const lines = normalized.split('\n');
  // A trailing newline produces a final empty element we don't want as a line.
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Compute the line-level edit script between two line arrays via LCS. */
export function diffLines(a: ReadonlyArray<string>, b: ReadonlyArray<string>): DiffOp[] {
  const n = a.length;
  const m = b.length;
  // DP table of LCS lengths.
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] =
        a[i] === b[j] ? dp[i + 1]?.[j + 1]! + 1 : Math.max(dp[i + 1]?.[j]!, dp[i]?.[j + 1]!);
    }
  }
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ kind: 'eq', line: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]?.[j]! >= dp[i]?.[j + 1]!) {
      ops.push({ kind: 'del', line: a[i]! });
      i++;
    } else {
      ops.push({ kind: 'ins', line: b[j]! });
      j++;
    }
  }
  while (i < n) ops.push({ kind: 'del', line: a[i++]! });
  while (j < m) ops.push({ kind: 'ins', line: b[j++]! });
  return ops;
}

export interface UnifiedDiffOptions {
  readonly context?: number;
  readonly fromFile?: string;
  readonly toFile?: string;
}

interface Hunk {
  aStart: number;
  aLen: number;
  bStart: number;
  bLen: number;
  lines: string[];
}

/**
 * Render a unified diff (with `context` lines around each change). Returns an
 * empty string when the inputs are identical.
 */
export function unifiedDiff(aText: string, bText: string, opts: UnifiedDiffOptions = {}): string {
  const context = Math.max(0, opts.context ?? 3);
  const a = splitLines(aText);
  const b = splitLines(bText);
  const ops = diffLines(a, b);
  if (ops.every((o) => o.kind === 'eq')) return '';

  // Mark which ops are within `context` of a change so we can group hunks.
  const changed = ops.map((o) => o.kind !== 'eq');
  const keep = new Array<boolean>(ops.length).fill(false);
  for (let k = 0; k < ops.length; k++) {
    if (!changed[k]) continue;
    for (let d = -context; d <= context; d++) {
      const idx = k + d;
      if (idx >= 0 && idx < ops.length) keep[idx] = true;
    }
  }

  const hunks: Hunk[] = [];
  let cur: Hunk | null = null;
  let aLine = 1;
  let bLine = 1;
  for (let k = 0; k < ops.length; k++) {
    const op = ops[k]!;
    const aAdvance = op.kind !== 'ins';
    const bAdvance = op.kind !== 'del';
    if (keep[k]) {
      if (!cur) {
        cur = { aStart: aLine, aLen: 0, bStart: bLine, bLen: 0, lines: [] };
        hunks.push(cur);
      }
      const prefix = op.kind === 'eq' ? ' ' : op.kind === 'del' ? '-' : '+';
      cur.lines.push(`${prefix}${op.line}`);
      if (aAdvance) cur.aLen++;
      if (bAdvance) cur.bLen++;
    } else {
      cur = null;
    }
    if (aAdvance) aLine++;
    if (bAdvance) bLine++;
  }

  const out: string[] = [];
  out.push(`--- ${opts.fromFile ?? 'a'}`);
  out.push(`+++ ${opts.toFile ?? 'b'}`);
  for (const h of hunks) {
    const aHead =
      h.aLen === 0 ? `${h.aStart - 1},0` : h.aLen === 1 ? `${h.aStart}` : `${h.aStart},${h.aLen}`;
    const bHead =
      h.bLen === 0 ? `${h.bStart - 1},0` : h.bLen === 1 ? `${h.bStart}` : `${h.bStart},${h.bLen}`;
    out.push(`@@ -${aHead} +${bHead} @@`);
    out.push(...h.lines);
  }
  return out.join('\n');
}

export interface DiffStats {
  readonly added: number;
  readonly removed: number;
  readonly unchanged: number;
}

export function diffStats(aText: string, bText: string): DiffStats {
  const ops = diffLines(splitLines(aText), splitLines(bText));
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const o of ops) {
    if (o.kind === 'ins') added++;
    else if (o.kind === 'del') removed++;
    else unchanged++;
  }
  return { added, removed, unchanged };
}
