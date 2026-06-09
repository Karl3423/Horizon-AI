import { describe, expect, it } from 'vitest';
import { normalizeStepKeys, resolveStepInput } from '../system/workflow-run-utils.js';

describe('resolveStepInput', () => {
  const ctx = {
    steps: { fetch: { status: 200, body: 'hello', items: [1, 2, 3] }, step1: { value: 7 } },
  };

  it('resolves a whole-string token preserving type', () => {
    expect(resolveStepInput('{{steps.fetch.status}}', ctx)).toBe(200);
    expect(resolveStepInput('{{steps.fetch.items}}', ctx)).toEqual([1, 2, 3]);
  });

  it('interpolates tokens inside larger strings', () => {
    expect(resolveStepInput('body=={{steps.fetch.body}}', ctx)).toBe('body==hello');
  });

  it('recurses into objects and arrays', () => {
    const out = resolveStepInput(
      { a: '{{steps.step1.value}}', b: ['{{steps.fetch.status}}'] },
      ctx,
    );
    expect(out).toEqual({ a: 7, b: [200] });
  });

  it('leaves unknown references as empty/undefined', () => {
    expect(resolveStepInput('{{steps.missing.x}}', ctx)).toBeUndefined();
    expect(resolveStepInput('v={{steps.missing.x}}', ctx)).toBe('v=');
  });
});

describe('normalizeStepKeys', () => {
  it('defaults missing ids to stepN', () => {
    expect(
      normalizeStepKeys([{ toolId: 'a' }, { id: 'fetch', toolId: 'b' }, { toolId: 'c' }]),
    ).toEqual(['step1', 'fetch', 'step3']);
  });

  it('rejects duplicate ids', () => {
    expect(() =>
      normalizeStepKeys([
        { id: 'x', toolId: 'a' },
        { id: 'x', toolId: 'b' },
      ]),
    ).toThrow(/Duplicate/);
  });
});
