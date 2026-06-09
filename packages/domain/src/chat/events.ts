import type { ChatId, MessageId, UserId } from '@horizon/shared-utils';
import type { DomainEvent } from '../shared/domain-event.js';

export type ChatCreated = DomainEvent<{ chatId: ChatId; ownerId: UserId; title: string }>;
export type MessageAdded = DomainEvent<{
  chatId: ChatId;
  messageId: MessageId;
  role: 'user' | 'assistant' | 'system' | 'tool';
}>;
