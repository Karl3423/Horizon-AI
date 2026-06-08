import type { Chat, Message } from '@horizon/domain';
import type { ChatId, MessageId, UserId } from '@horizon/shared-utils';

export interface ChatRepositoryPort {
  findById(id: ChatId): Promise<Chat | null>;
  listForUser(userId: UserId, opts?: { limit?: number; cursor?: string }): Promise<Chat[]>;
  save(chat: Chat): Promise<void>;
  delete(id: ChatId): Promise<void>;
}

export interface MessageRepositoryPort {
  save(message: Message, attachmentFileIds?: string[]): Promise<void>;
  findById(id: MessageId): Promise<Message | null>;
  listForChat(chatId: ChatId, opts?: { limit?: number; cursor?: string }): Promise<Message[]>;
}
