import { type MemoryId, type UserId, newMemoryId } from '@horizon/shared-utils';
import { DomainError } from '../errors.js';
import { AggregateRoot } from '../shared/aggregate-root.js';

export type MemoryType = 'session' | 'chat' | 'task' | 'knowledge' | 'preference';

export interface MemoryProps {
  readonly userId: UserId;
  readonly type: MemoryType;
  content: string;
  metadata: Record<string, unknown> | null;
  embedding: readonly number[] | null;
  createdAt: Date;
  updatedAt: Date;
}

export class Memory extends AggregateRoot<MemoryId> {
  private constructor(
    id: MemoryId,
    private props: MemoryProps,
  ) {
    super(id);
  }

  static create(input: {
    userId: UserId;
    type: MemoryType;
    content: string;
    metadata?: Record<string, unknown> | null;
    embedding?: readonly number[] | null;
  }): Memory {
    if (input.content.length === 0) throw new DomainError('Memory content cannot be empty');
    if (input.content.length > 50_000) throw new DomainError('Memory content too long');
    const now = new Date();
    return new Memory(newMemoryId(), {
      userId: input.userId,
      type: input.type,
      content: input.content,
      metadata: input.metadata ?? null,
      embedding: input.embedding ?? null,
      createdAt: now,
      updatedAt: now,
    });
  }

  static restore(id: MemoryId, props: MemoryProps): Memory {
    return new Memory(id, props);
  }

  get userId(): UserId {
    return this.props.userId;
  }
  get type(): MemoryType {
    return this.props.type;
  }
  get content(): string {
    return this.props.content;
  }
  get embedding(): readonly number[] | null {
    return this.props.embedding;
  }
  get metadata(): Record<string, unknown> | null {
    return this.props.metadata;
  }

  setEmbedding(vec: readonly number[]): void {
    this.props.embedding = vec;
    this.props.updatedAt = new Date();
  }
}
