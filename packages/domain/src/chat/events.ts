import type { DomainEvent } from '../shared/domain-event.js';
import type { ChatId, MessageId, UserId } from '@horizon/shared-utils';

export type ChatCreated = DomainEvent<{ chatId: ChatId; ownerId: UserId; title: string }>;
export type MessageAdded = DomainEvent<{
  chatId: ChatId;
  messageId: MessageId;
  role: 'user' | 'assistant' | 'system' | 'tool';
}>;
