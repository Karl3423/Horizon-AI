import { defineTool } from '@horizon/tool-framework';
import Ajv from 'ajv';
import { z } from 'zod';

const Input = z
  .object({
    value: z.unknown(),
    expect: z.unknown().optional(),
    schema: z.record(z.string(), z.unknown()).optional(),
    message: z.string().max(2000).optional(),
  })
  .strict();

const Output = z
  .object({
    ok: z.boolean(),
    message: z.string().optional(),
  })
  .strict();

/** Order-insensitive structural equality for JSON-ish values. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const oa = a as Record<string, unknown>;
    const ob = b as Record<string, unknown>;
    const ka = Object.keys(oa);
    const kb = Object.keys(ob);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(ob, k) && deepEqual(oa[k], ob[k]));
  }
  return false;
}

export const SystemAssertTool = defineTool({
  id: 'system.assert',
  name: 'Assert',
  description:
    'Guard step that validates a value and fails the step (throws) when the check does not hold. Three modes: pass a JSON `schema` to validate the value against (Ajv), pass `expect` to require deep equality, or pass neither to assert the value is truthy. On success returns `{ ok: true }`; on failure throws with a clear message (override via `message`).',
  category: 'system',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    let ok: boolean;
    let detail: string;

    if (input.schema) {
      const ajv = new Ajv({ allErrors: true, strict: false });
      let validate: ReturnType<typeof ajv.compile>;
      try {
        validate = ajv.compile(input.schema as object);
      } catch (err) {
        throw new Error(`Invalid JSON schema: ${(err as Error).message}`);
      }
      ok = validate(input.value) as boolean;
      detail = ok
        ? 'value matches schema'
        : `value failed schema validation: ${(validate.errors ?? [])
            .map((e) => `${e.instancePath || '/'} ${e.message}`)
            .join('; ')}`;
    } else if (input.expect !== undefined) {
      ok = deepEqual(input.value, input.expect);
      detail = ok
        ? 'value equals expected'
        : `value did not equal expected. got=${JSON.stringify(input.value)} expected=${JSON.stringify(input.expect)}`;
    } else {
      ok = Boolean(input.value);
      detail = ok ? 'value is truthy' : 'value is falsy';
    }

    if (!ok) {
      throw new Error(input.message ?? `Assertion failed: ${detail}`);
    }
    return { ok: true, ...(input.message !== undefined && { message: input.message }) };
  },
});
