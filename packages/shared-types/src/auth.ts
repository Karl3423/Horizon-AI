import { z } from 'zod';
import { IdSchema, TimestampSchema } from './common.js';

export const RoleSchema = z.enum(['user', 'admin', 'system']);
export type Role = z.infer<typeof RoleSchema>;

export const RegisterRequestSchema = z.object({
  email: z.string().email().toLowerCase().max(254),
  password: z.string().min(12).max(256),
  displayName: z.string().min(1).max(64).optional(),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const TokenPairSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().positive(),
});
export type TokenPair = z.infer<typeof TokenPairSchema>;

export const UserDtoSchema = z.object({
  id: IdSchema,
  email: z.string().email(),
  displayName: z.string().nullable(),
  role: RoleSchema,
  createdAt: TimestampSchema,
});
export type UserDto = z.infer<typeof UserDtoSchema>;

export const AuthResponseSchema = z.object({
  user: UserDtoSchema,
  tokens: TokenPairSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
