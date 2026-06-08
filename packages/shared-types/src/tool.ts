import { z } from 'zod';

export const ToolCategorySchema = z.enum([
  'documents',
  'files',
  'audio',
  'images',
  'video',
  'code',
  'internet',
  'data',
  'system',
]);
export type ToolCategory = z.infer<typeof ToolCategorySchema>;

export const ToolDescriptorSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: ToolCategorySchema,
  requiresSandbox: z.boolean(),
  permissions: z.array(z.string()),
  inputSchemaJson: z.unknown(),
  outputSchemaJson: z.unknown(),
});
export type ToolDescriptor = z.infer<typeof ToolDescriptorSchema>;
