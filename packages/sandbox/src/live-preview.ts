import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { SandboxId } from '@horizon/shared-utils';

/**
 * A long-lived sandbox attached to a running HTTP server (e.g. a static
 * `python3 -m http.server` for a web project). Identified by its own
 * `previewId` so the frontend can iframe `/api/v1/previews/:id/...`
 * without leaking sandbox internals.
 *
 * Sandbox lifecycle handover: once a tool registers a `LivePreview`, the
 * `PlanExecutor` MUST NOT destroy the sandbox at end-of-task. Instead,
 * the worker's reaper destroys it when `lastAccessAt + ttlMs < now`.
 */
export interface LivePreview {
  readonly id: string;
  readonly taskId: string;
  readonly chatId: string | null;
  readonly userId: string;
  readonly sandboxId: SandboxId;
  /** Host:port-style endpoint where the API can reach the sandbox. */
  readonly host: string;
  readonly port: number;
  readonly entrypoint: string;
  readonly createdAt: number;
  readonly lastAccessAt: number;
  /** Idle TTL in ms. After this many ms without access, the reaper kills it. */
  readonly ttlMs: number;
}

export interface CreateLivePreviewInput {
  readonly taskId: string;
  readonly chatId: string | null;
  readonly userId: string;
  readonly sandboxId: SandboxId;
  readonly host: string;
  readonly port: number;
  readonly entrypoint: string;
  /** Defaults to 30 minutes. */
  readonly ttlMs?: number;
}

export interface LivePreviewRegistry {
  create(input: CreateLivePreviewInput): Promise<LivePreview>;
  get(previewId: string): Promise<LivePreview | null>;
  touch(previewId: string): Promise<void>;
  /** Synchronous check used by PlanExecutor in `finally`. */
  isSandboxAttached(sandboxId: SandboxId): boolean;
  /** Mark a sandbox as attached (in-process mirror of Redis state). */
  rememberAttached(sandboxId: SandboxId): void;
  /** Returns expired previews and removes them from Redis. */
  reapExpired(now?: number): Promise<LivePreview[]>;
  destroy(previewId: string): Promise<void>;
}

const DEFAULT_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Redis-backed LivePreview registry.
 *
 * Storage layout:
 *   - `livepreview:<id>` — JSON-encoded LivePreview (TTL = ttlMs).
 *   - `livepreview-index` — Sorted set of (previewId, expireAtMs) for the reaper.
 *
 * In-process mirror: `attachedSandboxIds: Set<SandboxId>` lets the
 * PlanExecutor decide "skip destroy" without a Redis round-trip in the
 * hot path.
 */
export class RedisLivePreviewRegistry implements LivePreviewRegistry {
  private readonly attachedSandboxIds = new Set<SandboxId>();

  constructor(private readonly redis: Redis) {}

  async create(input: CreateLivePreviewInput): Promise<LivePreview> {
    const now = Date.now();
    const ttlMs = input.ttlMs ?? DEFAULT_TTL_MS;
    const preview: LivePreview = {
      id: randomUUID(),
      taskId: input.taskId,
      chatId: input.chatId,
      userId: input.userId,
      sandboxId: input.sandboxId,
      host: input.host,
      port: input.port,
      entrypoint: input.entrypoint,
      createdAt: now,
      lastAccessAt: now,
      ttlMs,
    };
    const expireAtMs = now + ttlMs;
    const json = JSON.stringify(preview);
    await this.redis
      .multi()
      .set(keyFor(preview.id), json, 'PX', ttlMs)
      .zadd(INDEX_KEY, expireAtMs, preview.id)
      .exec();
    this.attachedSandboxIds.add(input.sandboxId);
    return preview;
  }

  async get(previewId: string): Promise<LivePreview | null> {
    const raw = await this.redis.get(keyFor(previewId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LivePreview;
    } catch {
      return null;
    }
  }

  async touch(previewId: string): Promise<void> {
    const existing = await this.get(previewId);
    if (!existing) return;
    const now = Date.now();
    const updated: LivePreview = { ...existing, lastAccessAt: now };
    const expireAtMs = now + existing.ttlMs;
    await this.redis
      .multi()
      .set(keyFor(previewId), JSON.stringify(updated), 'PX', existing.ttlMs)
      .zadd(INDEX_KEY, expireAtMs, previewId)
      .exec();
  }

  isSandboxAttached(sandboxId: SandboxId): boolean {
    return this.attachedSandboxIds.has(sandboxId);
  }

  rememberAttached(sandboxId: SandboxId): void {
    this.attachedSandboxIds.add(sandboxId);
  }

  async reapExpired(now: number = Date.now()): Promise<LivePreview[]> {
    const expiredIds = await this.redis.zrangebyscore(INDEX_KEY, 0, now);
    if (expiredIds.length === 0) return [];
    const out: LivePreview[] = [];
    for (const id of expiredIds) {
      const existing = await this.get(id);
      // Drop the index entry regardless — either the preview is gone
      // (orphan reference) or we're about to remove it.
      await this.redis.zrem(INDEX_KEY, id);
      if (!existing) continue;
      await this.redis.del(keyFor(id));
      this.attachedSandboxIds.delete(existing.sandboxId);
      out.push(existing);
    }
    return out;
  }

  async destroy(previewId: string): Promise<void> {
    const existing = await this.get(previewId);
    await this.redis.multi().del(keyFor(previewId)).zrem(INDEX_KEY, previewId).exec();
    if (existing) this.attachedSandboxIds.delete(existing.sandboxId);
  }
}

const INDEX_KEY = 'livepreview:index';

function keyFor(previewId: string): string {
  return `livepreview:${previewId}`;
}
