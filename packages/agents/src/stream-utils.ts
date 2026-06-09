import type { CompletionChunk } from '@horizon/ai-router';
import { jsonrepair } from 'jsonrepair';

export interface CompletionResult {
  readonly text: string;
  readonly toolCalls: ReadonlyArray<{ id: string; name: string; args: string }>;
  readonly finishReason: 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'error';
  readonly usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
}

export async function collectCompletion(
  stream: AsyncIterable<CompletionChunk>,
): Promise<CompletionResult> {
  let text = '';
  const toolCalls: Array<{ id: string; name: string; args: string }> = [];
  let finishReason: CompletionResult['finishReason'] = 'stop';
  let usage: CompletionResult['usage'];
  for await (const chunk of stream) {
    if (chunk.type === 'text') text += chunk.delta;
    else if (chunk.type === 'tool_call')
      toolCalls.push({ id: chunk.id, name: chunk.name, args: chunk.args });
    else if (chunk.type === 'done') {
      finishReason = chunk.finishReason;
      usage = chunk.usage;
    }
  }
  return { text, toolCalls, finishReason, ...(usage && { usage }) };
}

/**
 * Best-effort parse of LLM output into JSON. Real models routinely violate
 * strict JSON: trailing commas, single quotes, unquoted keys, Python literals
 * (None/True/False), surrounding prose, ```json fences, and — when a response
 * hits the token cap — truncated objects missing their closing brackets.
 *
 * Strategy (each step only runs if the previous failed):
 *   1. Strict {@link JSON.parse} (the happy path, no repair overhead).
 *   2. A fenced ```json block, parsed/repaired.
 *   3. The outermost {...} / [...] slice, repaired (drops surrounding prose).
 *   4. The whole string, repaired (handles trailing commas, truncation, …).
 *
 * Returns `null` when nothing yields valid JSON. Callers still validate the
 * shape with zod, so a loosely-repaired value can never bypass schema checks.
 */
export function tryParseJson<T = unknown>(s: string): T | null {
  if (typeof s !== 'string' || s.trim().length === 0) return null;

  try {
    return JSON.parse(s) as T;
  } catch {
    // fall through to repair strategies
  }

  const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/.exec(s);
  if (fenced?.[1]) {
    const inner = repairParse<T>(fenced[1]);
    if (inner !== null) return inner;
  }

  const slice = extractJsonSlice(s);
  if (slice) {
    const sliced = repairParse<T>(slice);
    if (sliced !== null) return sliced;
  }

  return repairParse<T>(s);
}

function repairParse<T>(s: string): T | null {
  try {
    return JSON.parse(jsonrepair(s)) as T;
  } catch {
    return null;
  }
}

/**
 * Narrow a string to its outermost JSON object/array span so surrounding
 * prose ("Sure! Here is the plan: {…}") doesn't get folded into the result.
 */
function extractJsonSlice(s: string): string | null {
  const firstObj = s.indexOf('{');
  const firstArr = s.indexOf('[');
  let start: number;
  if (firstObj === -1) start = firstArr;
  else if (firstArr === -1) start = firstObj;
  else start = Math.min(firstObj, firstArr);
  if (start === -1) return null;

  const close = s[start] === '{' ? '}' : ']';
  const end = s.lastIndexOf(close);
  if (end <= start) {
    // No closing bracket (truncated output) — repair from the open bracket on.
    return s.slice(start);
  }
  return s.slice(start, end + 1);
}
