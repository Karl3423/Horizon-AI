import IORedis, { type Redis, type RedisOptions } from 'ioredis';

export type { Redis };

const cached = new Map<string, Redis>();

/**
 * Pooled Redis connections. BullMQ requires `maxRetriesPerRequest: null`
 * on the connection it uses, so we expose a dedicated factory.
 */
export function getRedis(url: string, db = 0, opts: RedisOptions = {}): Redis {
  const key = `${url}/${db}`;
  const existing = cached.get(key);
  if (existing) return existing;
  const conn = new IORedis(url, { db, lazyConnect: false, ...opts });
  cached.set(key, conn);
  return conn;
}

export function getQueueRedis(url: string, db: number): Redis {
  return getRedis(url, db, { maxRetriesPerRequest: null, enableReadyCheck: true });
}

export async function disconnectAllRedis(): Promise<void> {
  await Promise.all(Array.from(cached.values()).map((r) => r.quit()));
  cached.clear();
}
