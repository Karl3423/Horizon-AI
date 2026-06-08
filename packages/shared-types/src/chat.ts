import { z } from 'zod';
import { IdSchema, TimestampSchema } from './common.js';

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system', 'tool']);
export type MessageRole = z.infer<typeof MessageRoleSchema>;

export const MessageContentPartSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({
    type: z.literal('image'),
    fileId: IdSchema,
    mime: z.string(),
  }),
  z.object({
    type: z.literal('file'),
    fileId: IdSchema,
    name: z.string(),
    mime: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal('tool_call'),
    toolId: z.string(),
    input: z.record(z.unknown()),
  }),
  z.object({
    type: z.literal('tool_result'),
    toolId: z.string(),
    output: z.unknown(),
    error: z.string().optional(),
  }),
]);
export type MessageContentPart = z.infer<typeof MessageContentPartSchema>;

export const MessageDtoSchema = z.object({
  id: IdSchema,
  chatId: IdSchema,
  role: MessageRoleSchema,
  content: z.array(MessageContentPartSchema),
  createdAt: TimestampSchema,
  taskId: IdSchema.nullable().optional(),
});
export type MessageDto = z.infer<typeof MessageDtoSchema>;

export const ChatDtoSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  title: z.string(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  lastMessageAt: TimestampSchema.nullable(),
});
export type ChatDto = z.infer<typeof ChatDtoSchema>;

export const CreateChatRequestSchema = z.object({
  title: z.string().max(120).optional(),
});
export type CreateChatRequest = z.infer<typeof CreateChatRequestSchema>;

export const UpdateChatRequestSchema = z.object({
  title: z.string().trim().min(1).max(120),
});
export type UpdateChatRequest = z.infer<typeof UpdateChatRequestSchema>;

export const SendMessageRequestSchema = z.object({
  content: z.string().min(1).max(50_000),
  attachments: z.array(IdSchema).max(20).optional(),
  modelOverride: z.string().optional(),
  modeOverride: z.enum(['chat', 'task']).optional(),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;
