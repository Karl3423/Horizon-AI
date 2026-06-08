import { describe, it, expect } from 'vitest';
import { err, ok } from '../result.js';

describe('Result', () => {
  it('ok holds value', () => {
    const r = ok(42);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(42);
  });
  it('err holds error', () => {
    const r = err(new Error('nope'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toBe('nope');
  });
});
