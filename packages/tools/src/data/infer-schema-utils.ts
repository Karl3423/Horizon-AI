/**
 * Pure JSON-Schema (draft-07 flavour) inference from sample data plus an
 * optional Zod source-snippet emitter. No dependencies — fully unit-testable.
 */

export type JsonSchema = Record<string, unknown>;

export function inferJsonSchema(value: unknown): JsonSchema {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) {
    if (value.length === 0) return { type: 'array', items: {} };
    return { type: 'array', items: mergeSchemas(value.map(inferJsonSchema)) };
  }
  switch (typeof value) {
    case 'string':
      return { type: 'string' };
    case 'number':
      return Number.isInteger(value) ? { type: 'integer' } : { type: 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'object':
      return inferObjectSchema(value as Record<string, unknown>);
    default:
      // bigint / undefined / function / symbol — not representable.
      return {};
  }
}

function inferObjectSchema(obj: Record<string, unknown>): JsonSchema {
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const key of Object.keys(obj)) {
    properties[key] = inferJsonSchema(obj[key]);
    required.push(key);
  }
  const schema: JsonSchema = { type: 'object', properties };
  if (required.length > 0) schema.required = required;
  return schema;
}

/** Merge sibling schemas (e.g. array element schemas) into a single schema. */
export function mergeSchemas(schemas: JsonSchema[]): JsonSchema {
  const unique: JsonSchema[] = [];
  const seen = new Set<string>();
  for (const s of schemas) {
    const key = JSON.stringify(s);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(s);
    }
  }
  if (unique.length === 0) return {};
  if (unique.length === 1) return unique[0]!;

  // All objects → deep-merge their properties.
  if (unique.every((s) => s.type === 'object')) {
    return mergeObjectSchemas(unique);
  }
  // All arrays → merge item schemas.
  if (unique.every((s) => s.type === 'array')) {
    const items = unique
      .map((s) => s.items)
      .filter((it): it is JsonSchema => it !== undefined && typeof it === 'object');
    return { type: 'array', items: items.length ? mergeSchemas(items) : {} };
  }
  return { anyOf: unique };
}

function mergeObjectSchemas(objects: JsonSchema[]): JsonSchema {
  const propGroups = new Map<string, JsonSchema[]>();
  const presence = new Map<string, number>();
  for (const obj of objects) {
    const props = (obj.properties as Record<string, JsonSchema>) ?? {};
    for (const [k, v] of Object.entries(props)) {
      if (!propGroups.has(k)) propGroups.set(k, []);
      propGroups.get(k)!.push(v);
      presence.set(k, (presence.get(k) ?? 0) + 1);
    }
  }
  const properties: Record<string, JsonSchema> = {};
  const required: string[] = [];
  for (const [k, group] of propGroups) {
    properties[k] = mergeSchemas(group);
    if (presence.get(k) === objects.length) required.push(k);
  }
  const merged: JsonSchema = { type: 'object', properties };
  if (required.length > 0) merged.required = required;
  return merged;
}

function isIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

/** Emit a Zod source-code snippet equivalent to the given JSON schema. */
export function jsonSchemaToZod(schema: JsonSchema, indent = 0): string {
  const pad = '  '.repeat(indent);
  const padInner = '  '.repeat(indent + 1);

  if (Array.isArray(schema.anyOf)) {
    const members = (schema.anyOf as JsonSchema[]).map((s) => jsonSchemaToZod(s, indent));
    return `z.union([${members.join(', ')}])`;
  }

  const type = schema.type;
  switch (type) {
    case 'string':
      return 'z.string()';
    case 'integer':
      return 'z.number().int()';
    case 'number':
      return 'z.number()';
    case 'boolean':
      return 'z.boolean()';
    case 'null':
      return 'z.null()';
    case 'array': {
      const items = (schema.items as JsonSchema) ?? {};
      const inner = Object.keys(items).length ? jsonSchemaToZod(items, indent) : 'z.unknown()';
      return `z.array(${inner})`;
    }
    case 'object': {
      const props = (schema.properties as Record<string, JsonSchema>) ?? {};
      const required = new Set((schema.required as string[]) ?? []);
      const keys = Object.keys(props);
      if (keys.length === 0) return 'z.object({})';
      const lines = keys.map((k) => {
        const key = isIdentifier(k) ? k : JSON.stringify(k);
        let expr = jsonSchemaToZod(props[k]!, indent + 1);
        if (!required.has(k)) expr += '.optional()';
        return `${padInner}${key}: ${expr},`;
      });
      return `z.object({\n${lines.join('\n')}\n${pad}})`;
    }
    default:
      return 'z.unknown()';
  }
}
