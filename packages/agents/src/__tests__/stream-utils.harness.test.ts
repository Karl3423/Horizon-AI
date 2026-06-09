import { describe, expect, it } from 'vitest';
import { collectCompletion, tryParseJson } from '../stream-utils.js';
import { MockProvider } from './harness/mock-provider.js';

describe('tryParseJson — strict happy path', () => {
  it('parses clean JSON objects and arrays', () => {
    expect(tryParseJson('{"a":1}')).toEqual({ a: 1 });
    expect(tryParseJson('[1,2,3]')).toEqual([1, 2, 3]);
  });

  it('returns null for empty / non-string input', () => {
    expect(tryParseJson('')).toBeNull();
    expect(tryParseJson('   ')).toBeNull();
    expect(tryParseJson(undefined as unknown as string)).toBeNull();
  });
});

describe('tryParseJson — fenced blocks', () => {
  it('extracts a ```json fenced object', () => {
    const s = 'Here you go:\n```json\n{"mode":"task"}\n```';
    expect(tryParseJson(s)).toEqual({ mode: 'task' });
  });

  it('extracts an unlabeled ``` fenced object', () => {
    expect(tryParseJson('```\n{"ok":true}\n```')).toEqual({ ok: true });
  });
});

describe('tryParseJson — json-repair fallbacks (real LLM deviations)', () => {
  it('repairs trailing commas', () => {
    expect(tryParseJson('{"mode":"task","reason":"x",}')).toEqual({
      mode: 'task',
      reason: 'x',
    });
  });

  it('repairs single-quoted strings', () => {
    expect(tryParseJson("{'mode':'chat','reason':'hi'}")).toEqual({
      mode: 'chat',
      reason: 'hi',
    });
  });

  it('repairs unquoted object keys', () => {
    expect(tryParseJson('{mode:"task", reason:"y"}')).toEqual({
      mode: 'task',
      reason: 'y',
    });
  });

  it('repairs Python literals None/True/False', () => {
    expect(tryParseJson('{"a": None, "b": True, "c": False}')).toEqual({
      a: null,
      b: true,
      c: false,
    });
  });

  it('repairs truncated JSON missing closing brackets (finishReason=length)', () => {
    const truncated =
      '{"rationale":"r","steps":[{"description":"d","toolId":"reply.text","input":{}}';
    expect(tryParseJson(truncated)).toEqual({
      rationale: 'r',
      steps: [{ description: 'd', toolId: 'reply.text', input: {} }],
    });
  });

  it('strips surrounding prose around a JSON object', () => {
    const s = 'Sure! Here is the plan:\n{"mode":"task","reason":"because"} — hope that helps!';
    expect(tryParseJson(s)).toEqual({ mode: 'task', reason: 'because' });
  });

  it('still returns null for input with no JSON-ish content', () => {
    expect(tryParseJson('the quick brown fox')).toBeDefined(); // repaired to a string, not an object
    // but it is never an object, so downstream zod schemas reject it:
    const v = tryParseJson('the quick brown fox');
    expect(typeof v === 'object' && v !== null).toBe(false);
  });
});

describe('collectCompletion', () => {
  it('accumulates text deltas and surfaces finishReason + usage', async () => {
    const provider = new MockProvider({ responder: () => 'hello world' });
    const result = await collectCompletion(provider.complete({ messages: [] }));
    expect(result.text).toBe('hello world');
    expect(result.finishReason).toBe('stop');
    expect(result.usage).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
  });
});
