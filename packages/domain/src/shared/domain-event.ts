export interface DomainEvent<T = unknown> {
  readonly id: string;
  readonly type: string;
  readonly occurredAt: Date;
  readonly aggregateId: string;
  readonly payload: T;
}

export function createDomainEvent<T>(
  type: string,
  aggregateId: string,
  payload: T,
  id: string,
  occurredAt: Date = new Date(),
): DomainEvent<T> {
  return { id, type, aggregateId, payload, occurredAt };
}
