import { defineTool } from '@horizon/tool-framework';
import type { Tool, ToolRegistry } from '@horizon/tool-framework';
import { z } from 'zod';
import {
  type DeclaredStep,
  type WorkflowContext,
  normalizeStepKeys,
  resolveStepInput,
} from './workflow-run-utils.js';

const StepSchema = z
  .object({
    id: z
      .string()
      .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'invalid step id')
      .max(64)
      .optional(),
    toolId: z.string().min(1).max(200),
    input: z.unknown().optional(),
  })
  .strict();

const Input = z
  .object({
    steps: z.array(StepSchema).min(1).max(50),
    stopOnError: z.boolean().default(true),
  })
  .strict();

const StepResultSchema = z
  .object({
    id: z.string(),
    toolId: z.string(),
    ok: z.boolean(),
    output: z.unknown().nullable(),
    error: z.string().nullable(),
  })
  .strict();

const Output = z
  .object({
    success: z.boolean(),
    completed: z.number().int().nonnegative(),
    steps: z.array(StepResultSchema),
  })
  .strict();

const SELF_ID = 'system.workflow.run';

/**
 * `system.workflow.run` — execute a small declared sequence of tool steps via
 * the registry, passing earlier step outputs forward. A step's `input` may
 * reference prior outputs with `{{steps.<id>.<path>}}` (or `{{steps.stepN...}}`).
 * Requires the registry, so it is created via this factory in register-all.
 */
export function makeWorkflowRunTool(registry: ToolRegistry): Tool {
  return defineTool({
    id: SELF_ID,
    name: 'Run Workflow',
    description:
      'Executes an ordered sequence of tool steps, feeding earlier outputs into later inputs. Each step has a `toolId` and an optional `input`; reference prior results with `{{steps.<id>.<path>}}` (ids default to `step1`, `step2`, …). Set `stopOnError` to halt on the first failure. Nested workflow steps are not allowed.',
    category: 'system',
    inputSchema: Input,
    outputSchema: Output,
    permissions: [],
    weight: 3,
    async execute(ctx, raw) {
      const input = raw as z.infer<typeof Input>;
      const steps = input.steps as DeclaredStep[];
      const keys = normalizeStepKeys(steps);
      const wfCtx: WorkflowContext = { steps: {} };
      const results: Array<z.infer<typeof StepResultSchema>> = [];
      let success = true;
      let completed = 0;

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i]!;
        const key = keys[i]!;
        if (step.toolId === SELF_ID) {
          results.push({
            id: key,
            toolId: step.toolId,
            ok: false,
            output: null,
            error: 'Nested workflow steps are not allowed.',
          });
          success = false;
          if (input.stopOnError) break;
          continue;
        }
        const tool = registry.get(step.toolId);
        if (!tool) {
          results.push({
            id: key,
            toolId: step.toolId,
            ok: false,
            output: null,
            error: `Tool not found: ${step.toolId}`,
          });
          success = false;
          if (input.stopOnError) break;
          continue;
        }

        try {
          const resolvedInput = resolveStepInput(step.input ?? {}, wfCtx);
          const output = await tool.execute(ctx, resolvedInput);
          wfCtx.steps[key] = output;
          wfCtx.steps[`step${i + 1}`] = output;
          results.push({
            id: key,
            toolId: step.toolId,
            ok: true,
            output: output ?? null,
            error: null,
          });
          completed += 1;
        } catch (err) {
          results.push({
            id: key,
            toolId: step.toolId,
            ok: false,
            output: null,
            error: (err as Error).message,
          });
          success = false;
          if (input.stopOnError) break;
        }
      }

      return { success, completed, steps: results };
    },
  }) as Tool;
}
