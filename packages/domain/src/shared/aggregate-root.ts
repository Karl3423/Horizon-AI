import type { DomainEvent } from './domain-event.js';

/**
 * Base class for aggregate roots. Tracks uncommitted domain events
 * so the infrastructure layer can publish them after persistence.
 */
export abstract class AggregateRoot<TId extends string = string> {
  private _events: DomainEvent[] = [];

  protected constructor(public readonly id: TId) {}

  protected addEvent(event: DomainEvent): void {
    this._events.push(event);
  }

  pullEvents(): DomainEvent[] {
    const out = this._events;
    this._events = [];
    return out;
  }

  get hasUncommittedEvents(): boolean {
    return this._events.length > 0;
  }
}
