import { z } from 'zod';
import { IdSchema, TimestampSchema } from './common.js';

export const FileDtoSchema = z.object({
  id: IdSchema,
  ownerId: IdSchema,
  name: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().length(64),
  createdAt: TimestampSchema,
  downloadUrl: z.string().url().optional(),
});
export type FileDto = z.infer<typeof FileDtoSchema>;

export const UploadInitRequestSchema = z.object({
  name: z.string().min(1).max(255),
  mime: z.string().min(1).max(127),
  sizeBytes: z.number().int().positive().max(5_368_709_120),
});
export type UploadInitRequest = z.infer<typeof UploadInitRequestSchema>;

export const UploadInitResponseSchema = z.object({
  fileId: IdSchema,
  uploadUrl: z.string().url(),
  fields: z.record(z.string()).optional(),
});
export type UploadInitResponse = z.infer<typeof UploadInitResponseSchema>;
