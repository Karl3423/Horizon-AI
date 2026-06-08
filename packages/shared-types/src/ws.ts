import { z } from 'zod';
import { IdSchema } from './common.js';
import { StepDtoSchema, TaskStatusSchema } from './task.js';

export const WsEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('task:update'),
    taskId: IdSchema,
    status: TaskStatusSchema,
    at: z.string().datetime(),
  }),
  z.object({
    type: z.literal('task:step'),
    taskId: IdSchema,
    step: StepDtoSchema,
  }),
  z.object({
    type: z.literal('task:log'),
    taskId: IdSchema,
    stepId: IdSchema.nullable(),
    stream: z.enum(['stdout', 'stderr', 'system']),
    chunk: z.string(),
    at: z.string().datetime(),
  }),
  z.object({
    type: z.literal('task:complete'),
    taskId: IdSchema,
    result: z.unknown(),
    fileIds: z.array(IdSchema).default([]),
  }),
  z.object({
    type: z.literal('task:error'),
    taskId: IdSchema,
    message: z.string(),
  }),
  z.object({
    type: z.literal('message:chunk'),
    messageId: IdSchema,
    chatId: IdSchema,
    delta: z.string(),
  }),
  z.object({
    type: z.literal('message:done'),
    messageId: IdSchema,
    chatId: IdSchema,
  }),
]);
export type WsEvent = z.infer<typeof WsEventSchema>;
