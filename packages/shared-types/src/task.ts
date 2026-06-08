import { z } from 'zod';
import { IdSchema, TimestampSchema } from './common.js';

export const TaskStatusSchema = z.enum([
  'pending',
  'planning',
  'running',
  'validating',
  'completed',
  'failed',
  'cancelled',
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const StepStatusSchema = z.enum([
  'pending',
  'running',
  'succeeded',
  'failed',
  'skipped',
]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const StepDtoSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  index: z.number().int().nonnegative(),
  description: z.string(),
  toolId: z.string().nullable(),
  input: z.unknown(),
  output: z.unknown().nullable(),
  status: StepStatusSchema,
  errorMessage: z.string().nullable(),
  startedAt: TimestampSchema.nullable(),
  completedAt: TimestampSchema.nullable(),
});
export type StepDto = z.infer<typeof StepDtoSchema>;

export const PlanDtoSchema = z.object({
  rationale: z.string(),
  steps: z.array(StepDtoSchema),
  revision: z.number().int().nonnegative(),
});
export type PlanDto = z.infer<typeof PlanDtoSchema>;

export const TaskModeSchema = z.enum(['chat', 'task']);
export type TaskMode = z.infer<typeof TaskModeSchema>;

export const DeliverableSchema = z.object({
  type: z.string(),
  relPath: z.string(),
  fileId: z.string().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
});
export type DeliverableDto = z.infer<typeof DeliverableSchema>;

export const TaskDtoSchema = z.object({
  id: IdSchema,
  userId: IdSchema,
  chatId: IdSchema.nullable(),
  goal: z.string(),
  mode: TaskModeSchema.default('task'),
  workspaceDir: z.string().nullable(),
  deliverables: z.array(DeliverableSchema).default([]),
  status: TaskStatusSchema,
  plan: PlanDtoSchema.nullable(),
  result: z.unknown().nullable(),
  errorMessage: z.string().nullable(),
  warningMessage: z.string().nullable().default(null),
  /**
   * Cross-step task metadata produced by tools (e.g. `imageRefinement`,
   * `codeProject`). The shape is open-ended; UIs branch on individual
   * keys.
   */
  context: z.record(z.unknown()).nullable().default(null),
  createdAt: TimestampSchema,
  startedAt: TimestampSchema.nullable(),
  completedAt: TimestampSchema.nullable(),
});
export type TaskDto = z.infer<typeof TaskDtoSchema>;

export const CreateTaskRequestSchema = z.object({
  goal: z.string().min(1).max(10_000),
  chatId: IdSchema.optional(),
  attachments: z.array(IdSchema).optional(),
  context: z.record(z.unknown()).optional(),
});
export type CreateTaskRequest = z.infer<typeof CreateTaskRequestSchema>;
