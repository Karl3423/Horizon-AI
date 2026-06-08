import {
  newChatId,
  newNanoId,
  type ChatId,
  type UserId,
} from '@horizon/shared-utils';
import { AggregateRoot } from '../shared/aggregate-root.js';
import { createDomainEvent } from '../shared/domain-event.js';
import { DomainError } from '../errors.js';
import { Message, type MessageContent, type MessageRole } from './message.js';

export interface ChatProps {
  readonly ownerId: UserId;
  title: string;
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt: Date | null;
}

export class Chat extends AggregateRoot<ChatId> {
  private constructor(
    id: ChatId,
    private props: ChatProps,
  ) {
    super(id);
  }

  static create(input: { ownerId: UserId; title?: string }): Chat {
    const id = newChatId();
    const title = (input.title ?? 'New chat').trim().slice(0, 120) || 'New chat';
    const now = new Date();
    const chat = new Chat(id, {
      ownerId: input.ownerId,
      title,
      archived: false,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
    });
    chat.addEvent(
      createDomainEvent(
        'chat.created',
        id,
        { chatId: id, ownerId: input.ownerId, title },
        newNanoId(),
      ),
    );
    return chat;
  }

  static restore(id: ChatId, props: ChatProps): Chat {
    return new Chat(id, props);
  }

  get ownerId(): UserId {
    return this.props.ownerId;
  }
  get title(): string {
    return this.props.title;
  }
  get archived(): boolean {
    return this.props.archived;
  }
  get lastMessageAt(): Date | null {
    return this.props.lastMessageAt;
  }

  rename(title: string): void {
    const trimmed = title.trim().slice(0, 120);
    if (trimmed.length === 0) throw new DomainError('Title cannot be empty');
    this.props.title = trimmed;
    this.props.updatedAt = new Date();
  }

  archive(): void {
    if (this.props.archived) return;
    this.props.archived = true;
    this.props.updatedAt = new Date();
  }

  addMessage(input: {
    role: MessageRole;
    content: MessageContent;
  }): Message {
    if (this.props.archived) {
      throw new DomainError('Cannot add messages to archived chat');
    }
    const msg = Message.create({
      chatId: this.id,
      role: input.role,
      content: input.content,
    });
    this.props.lastMessageAt = msg.props.createdAt;
    this.props.updatedAt = msg.props.createdAt;
    this.addEvent(
      createDomainEvent(
        'chat.message_added',
        this.id,
        { chatId: this.id, messageId: msg.id, role: input.role },
        newNanoId(),
      ),
    );
    return msg;
  }
}
