import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { defineTool } from '../helpers.js';
import { ToolRegistry } from '../registry.js';

const Hello = defineTool({
  id: 'hello',
  name: 'Hello',
  description: 'echoes the input',
  category: 'system',
  inputSchema: z.object({ name: z.string() }),
  outputSchema: z.object({ greeting: z.string() }),
  async execute(_ctx, input) {
    return { greeting: `hi ${input.name}` };
  },
});

describe('ToolRegistry', () => {
  it('registers and looks up by id', () => {
    const r = new ToolRegistry();
    r.register(Hello);
    expect(r.get('hello')?.id).toBe('hello');
    expect(r.list()).toHaveLength(1);
  });

  it('describes tools without leaking handlers', () => {
    const r = new ToolRegistry();
    r.register(Hello);
    const desc = r.describe();
    expect(desc[0]?.id).toBe('hello');
    expect(desc[0]).not.toHaveProperty('execute');
  });
});
