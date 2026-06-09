import type { UserId } from '@horizon/shared-utils';
import type { DomainEvent } from '../shared/domain-event.js';

export type UserRegistered = DomainEvent<{
  userId: UserId;
  email: string;
  role: 'user' | 'admin' | 'system';
}>;

export type UserPasswordChanged = DomainEvent<{
  userId: UserId;
}>;

export type UserDeactivated = DomainEvent<{
  userId: UserId;
  reason?: string;
}>;
