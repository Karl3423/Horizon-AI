import { z } from 'zod';
import type { ToolCategory } from '@horizon/shared-types';
import type { Tool, ToolContext } from './tool.js';
import type { Permission } from './permissions.js';

export interface DefineToolInput<
  TIn extends z.ZodTypeAny,
  TOut extends z.ZodTypeAny,
> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ToolCategory;
  readonly inputSchema: TIn;
  readonly outputSchema: TOut;
  readonly requiresSandbox?: boolean;
  readonly sandboxProfile?: string;
  readonly permissions?: readonly Permission[];
  readonly weight?: number;
  execute(ctx: ToolContext, input: z.infer<TIn>): Promise<z.infer<TOut>>;
}

/**
 * Helper to define a strongly-typed tool. Wraps execute() with
 * schema validation on both input and output.
 */
export function defineTool<
  TIn extends z.ZodTypeAny,
  TOut extends z.ZodTypeAny,
>(input: DefineToolInput<TIn, TOut>): Tool<z.infer<TIn>, z.infer<TOut>> {
  return {
    id: input.id,
    name: input.name,
    description: input.description,
    category: input.category,
    inputSchema: input.inputSchema,
    outputSchema: input.outputSchema,
    requiresSandbox: input.requiresSandbox ?? false,
    ...(input.sandboxProfile !== undefined && { sandboxProfile: input.sandboxProfile }),
    permissions: input.permissions ?? [],
    weight: input.weight ?? 1,
    async execute(ctx, raw) {
      const validatedIn = input.inputSchema.parse(raw);
      const out = await input.execute(ctx, validatedIn);
      return input.outputSchema.parse(out);
    },
  };
}

export const EmptyInput = z.object({}).strict();
export type EmptyInput = z.infer<typeof EmptyInput>;
