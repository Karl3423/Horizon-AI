import { z } from 'zod';

export const AgentTypeSchema = z.enum([
  'planner',
  'research',
  'coding',
  'file',
  'audio',
  'video',
  'image',
  'memory',
  'validation',
]);
export type AgentType = z.infer<typeof AgentTypeSchema>;

export const AgentDescriptorSchema = z.object({
  type: AgentTypeSchema,
  name: z.string(),
  description: z.string(),
  capabilities: z.array(z.string()),
});
export type AgentDescriptor = z.infer<typeof AgentDescriptorSchema>;
