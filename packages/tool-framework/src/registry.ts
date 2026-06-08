import type { ToolDescriptor, ToolCategory } from '@horizon/shared-types';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { Tool } from './tool.js';

export class ToolRegistry {
  private readonly tools = new Map<string, Tool>();

  register<TIn, TOut>(tool: Tool<TIn, TOut>): void {
    if (this.tools.has(tool.id)) {
      throw new Error(`Tool already registered: ${tool.id}`);
    }
    this.tools.set(tool.id, tool as Tool);
  }

  registerMany(tools: ReadonlyArray<Tool>): void {
    for (const t of tools) this.register(t);
  }

  get(id: string): Tool | null {
    return this.tools.get(id) ?? null;
  }

  list(category?: ToolCategory): Tool[] {
    const all = Array.from(this.tools.values());
    return category ? all.filter((t) => t.category === category) : all;
  }

  describe(): ToolDescriptor[] {
    return this.list().map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      category: t.category,
      requiresSandbox: t.requiresSandbox,
      permissions: [...t.permissions] as string[],
      inputSchemaJson: zodToJsonSchema(t.inputSchema, { target: 'jsonSchema7' }),
      outputSchemaJson: zodToJsonSchema(t.outputSchema, { target: 'jsonSchema7' }),
    }));
  }

  /** JSON schemas suitable for LLM function-calling. */
  toFunctionCallSpecs(): Array<{ name: string; description: string; parameters: unknown }> {
    return this.list().map((t) => ({
      name: t.id,
      description: t.description,
      parameters: zodToJsonSchema(t.inputSchema, { target: 'jsonSchema7' }),
    }));
  }
}
