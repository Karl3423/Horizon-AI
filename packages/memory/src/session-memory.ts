import type { ChatId, UserId } from '@horizon/shared-utils';
import type { Redis } from 'ioredis';

const PREFIX = 'horizon:session:';
const DEFAULT_TTL_SEC = 60 * 60 * 24; // 24h
const MAX_ENTRIES = 64;

export interface SessionMemoryEntry {
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
  readonly at: string;
}

/**
 * Lightweight rolling chat context kept in Redis (cheap, fast, ephemeral).
 * Used by agents to recall the last few turns without DB hits.
 */
export class SessionMemoryStore {
  constructor(private readonly redis: Redis) {}

  private key(userId: UserId, chatId: ChatId): string {
    return `${PREFIX}${userId}:${chatId}`;
  }

  async append(userId: UserId, chatId: ChatId, entry: SessionMemoryEntry): Promise<void> {
    const key = this.key(userId, chatId);
    const pipeline = this.redis.pipeline();
    pipeline.rpush(key, JSON.stringify(entry));
    pipeline.ltrim(key, -MAX_ENTRIES, -1);
    pipeline.expire(key, DEFAULT_TTL_SEC);
    await pipeline.exec();
  }

  async recall(userId: UserId, chatId: ChatId, limit = 16): Promise<SessionMemoryEntry[]> {
    const raw = await this.redis.lrange(this.key(userId, chatId), -limit, -1);
    return raw
      .map((s) => {
        try {
          return JSON.parse(s) as SessionMemoryEntry;
        } catch {
          return null;
        }
      })
      .filter((x): x is SessionMemoryEntry => !!x);
  }

  async clear(userId: UserId, chatId: ChatId): Promise<void> {
    await this.redis.del(this.key(userId, chatId));
  }
}
