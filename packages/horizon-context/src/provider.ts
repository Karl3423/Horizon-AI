import type { UserId } from '@horizon/shared-utils';
import { z } from 'zod';

/**
 * Horizon Context Provider — a contract that other MiniApps (Messenger,
 * Calendar, Notes, Photos, Tasks, Finance, Health, Smart-Home, Travel,
 * Workspace) implement to surface their data to the AI agent. Providers
 * are read-only, scoped per user, and intentionally narrow.
 */

export const ContextItemSchema = z.object({
  id: z.string(),
  appId: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  url: z.string().optional(),
  occurredAt: z.string().datetime().optional(),
  score: z.number().optional(),
  metadata: z.record(z.unknown()).optional(),
});
export type ContextItem = z.infer<typeof ContextItemSchema>;

export interface ContextQuery {
  readonly userId: UserId;
  readonly query: string;
  readonly limit?: number;
  readonly since?: Date;
}

export interface HorizonContextProvider {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly capabilities: readonly string[];
  fetch(query: ContextQuery): Promise<ContextItem[]>;
  healthCheck?(): Promise<{ ok: boolean }>;
}
