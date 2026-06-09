/**
 * Pure helpers for `system.workflow.run`: resolve `{{steps.<id>.<path>}}`
 * references inside a step's input template against the outputs collected from
 * earlier steps. Reuses the dotted-path resolver from the JSON utils.
 */
import { getPath } from '../data/json-utils.js';

export interface WorkflowContext {
  /** Outputs of completed steps, keyed by step id (and numeric index). */
  readonly steps: Record<string, unknown>;
}

const WHOLE = /^\{\{\s*([\w.$[\]]+)\s*\}\}$/;
const TOKEN = /\{\{\s*([\w.$[\]]+)\s*\}\}/g;

function resolveRef(token: string, ctx: WorkflowContext): unknown {
  return getPath(ctx, token);
}

/** Deep-substitute references into a step input template. Whole-string single
 * tokens preserve the referenced value's type (e.g. numbers, arrays). */
export function resolveStepInput(template: unknown, ctx: WorkflowContext): unknown {
  if (typeof template === 'string') {
    const whole = WHOLE.exec(template);
    if (whole?.[1]) return resolveRef(whole[1], ctx);
    return template.replace(TOKEN, (_m, t: string) => {
      const v = resolveRef(t, ctx);
      return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    });
  }
  if (Array.isArray(template)) return template.map((t) => resolveStepInput(t, ctx));
  if (template && typeof template === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(template)) out[k] = resolveStepInput(v, ctx);
    return out;
  }
  return template;
}

export interface DeclaredStep {
  readonly id?: string;
  readonly toolId: string;
  readonly input?: unknown;
}

/** Assign a stable key (`id` or `stepN`) to each step and reject duplicates. */
export function normalizeStepKeys(steps: ReadonlyArray<DeclaredStep>): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  steps.forEach((s, i) => {
    const key = s.id ?? `step${i + 1}`;
    if (seen.has(key)) throw new Error(`Duplicate workflow step id: "${key}".`);
    seen.add(key);
    keys.push(key);
  });
  return keys;
}
