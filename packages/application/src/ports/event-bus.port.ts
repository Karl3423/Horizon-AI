import type { DomainEvent } from '@horizon/domain';

export interface EventBusPort {
  publish(event: DomainEvent | DomainEvent[]): Promise<void>;
  subscribe<T = unknown>(
    type: string,
    handler: (event: DomainEvent<T>) => void | Promise<void>,
  ): () => void;
}
