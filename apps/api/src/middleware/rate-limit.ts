import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Redis } from 'ioredis';
import { type RedisReply, RedisStore } from 'rate-limit-redis';

export function makeRateLimiter(opts: {
  redis: Redis;
  windowMs: number;
  max: number;
  prefix?: string;
}) {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: opts.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => req.actor?.userId ?? ipKeyGenerator(req.ip ?? '') ?? 'anon',
    store: new RedisStore({
      sendCommand: (...args: string[]) =>
        opts.redis.call(...(args as unknown as [string, ...string[]])) as Promise<RedisReply>,
      prefix: opts.prefix ?? 'horizon-ratelimit:',
    }),
  });
}
