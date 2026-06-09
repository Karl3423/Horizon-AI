import type { EventBusPort } from '@horizon/application';
import type { DomainEvent } from '@horizon/domain';
import type { Redis } from 'ioredis';

const CHANNEL_PREFIX = 'horizon:events:';

/**
 * EventBus backed by Redis Pub/Sub. Lightweight, at-most-once semantics —
 * for durable event delivery use the BullMQ queues instead.
 */
export class RedisEventBus implements EventBusPort {
  private readonly subscriber: Redis;
  private readonly handlers = new Map<string, Set<(e: DomainEvent) => void | Promise<void>>>();

  constructor(
    private readonly publisher: Redis,
    subscriber: Redis,
  ) {
    this.subscriber = subscriber;
    this.subscriber.on('message', (channel: string, payload: string) => {
      const type = channel.slice(CHANNEL_PREFIX.length);
      const set = this.handlers.get(type);
      if (!set) return;
      let event: DomainEvent;
      try {
        event = JSON.parse(payload);
      } catch {
        return;
      }
      for (const h of set) {
        Promise.resolve(h(event)).catch((e) => {
          console.error(`EventBus handler error for ${type}`, e);
        });
      }
    });
    this.subscriber.on('pmessage', (_pattern: string, channel: string, payload: string) => {
      const type = channel.slice(CHANNEL_PREFIX.length);
      const wildcard = this.handlers.get('*');
      if (!wildcard) return;
      let event: DomainEvent;
      try {
        event = JSON.parse(payload);
      } catch {
        return;
      }
      for (const h of wildcard) {
        Promise.resolve(h(event)).catch((e) => {
          console.error(`EventBus wildcard handler error for ${type}`, e);
        });
      }
    });
  }

  async publish(eventOrEvents: DomainEvent | DomainEvent[]): Promise<void> {
    const events = Array.isArray(eventOrEvents) ? eventOrEvents : [eventOrEvents];
    if (events.length === 0) return;
    const pipeline = this.publisher.pipeline();
    for (const ev of events) {
      pipeline.publish(`${CHANNEL_PREFIX}${ev.type}`, JSON.stringify(ev));
    }
    await pipeline.exec();
  }

  subscribe<T = unknown>(
    type: string,
    handler: (event: DomainEvent<T>) => void | Promise<void>,
  ): () => void {
    const typed = handler as unknown as (e: DomainEvent) => void | Promise<void>;
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
      if (type === '*') {
        void this.subscriber.psubscribe(`${CHANNEL_PREFIX}*`);
      } else {
        void this.subscriber.subscribe(`${CHANNEL_PREFIX}${type}`);
      }
    }
    set.add(typed);
    return () => {
      set?.delete(typed);
      if (set?.size === 0) {
        this.handlers.delete(type);
        if (type === '*') void this.subscriber.punsubscribe(`${CHANNEL_PREFIX}*`);
        else void this.subscriber.unsubscribe(`${CHANNEL_PREFIX}${type}`);
      }
    };
  }
}
