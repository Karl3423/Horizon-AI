import type { ChatRepositoryPort, MessageRepositoryPort } from '@horizon/application';
import {
  Chat,
  Message,
  MessageContent,
  type MessageContentPart,
  type MessageRole,
} from '@horizon/domain';
import type { ChatId, MessageId, TaskId, UserId } from '@horizon/shared-utils';
import type { Prisma, PrismaClient } from '../client.js';

export class ChatPortAdapter implements ChatRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: ChatId): Promise<Chat | null> {
    const row = await this.prisma.chat.findUnique({ where: { id } });
    return row ? toChat(row) : null;
  }

  async listForUser(
    userId: UserId,
    opts: { limit?: number; cursor?: string } = {},
  ): Promise<Chat[]> {
    const rows = await this.prisma.chat.findMany({
      where: { ownerId: userId },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: opts.limit ?? 20,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
    return rows.map(toChat);
  }

  async save(chat: Chat): Promise<void> {
    const data = {
      ownerId: chat.ownerId,
      title: chat.title,
      archived: chat.archived,
      lastMessageAt: chat.lastMessageAt,
    };
    await this.prisma.chat.upsert({
      where: { id: chat.id },
      create: { id: chat.id, ...data },
      update: data,
    });
  }

  async delete(id: ChatId): Promise<void> {
    await this.prisma.chat.delete({ where: { id } });
  }
}

export class MessagePortAdapter implements MessageRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async save(message: Message, attachmentFileIds: string[] = []): Promise<void> {
    const content = serializeContent(message.props.content);
    await this.prisma.message.upsert({
      where: { id: message.id },
      create: {
        id: message.id,
        chatId: message.props.chatId,
        role: message.props.role,
        content: content as Prisma.InputJsonValue,
        taskId: message.props.taskId ?? null,
        attachments: attachmentFileIds.length
          ? { create: attachmentFileIds.map((fileId) => ({ fileId })) }
          : undefined,
      },
      update: { content: content as Prisma.InputJsonValue },
    });
  }

  async findById(id: MessageId): Promise<Message | null> {
    const row = await this.prisma.message.findUnique({ where: { id } });
    return row ? toMessage(row) : null;
  }

  async listForChat(
    chatId: ChatId,
    opts: { limit?: number; cursor?: string } = {},
  ): Promise<Message[]> {
    const rows = await this.prisma.message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'asc' },
      take: opts.limit ?? 50,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
    return rows.map(toMessage);
  }
}

function toChat(row: {
  id: string;
  ownerId: string;
  title: string;
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt: Date | null;
}): Chat {
  return Chat.restore(row.id as ChatId, {
    ownerId: row.ownerId as UserId,
    title: row.title,
    archived: row.archived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    lastMessageAt: row.lastMessageAt,
  });
}

function toMessage(row: {
  id: string;
  chatId: string;
  role: string;
  content: Prisma.JsonValue;
  taskId: string | null;
  createdAt: Date;
}): Message {
  return Message.restore(row.id as MessageId, {
    chatId: row.chatId as ChatId,
    role: row.role as MessageRole,
    content: deserializeContent(row.content),
    taskId: row.taskId as TaskId | null,
    createdAt: row.createdAt,
  });
}

function serializeContent(content: MessageContent): { parts: MessageContentPart[] } {
  return { parts: [...content.parts] };
}

function deserializeContent(json: Prisma.JsonValue): MessageContent {
  if (json && typeof json === 'object' && !Array.isArray(json) && 'parts' in json) {
    const parts = (json as { parts: MessageContentPart[] }).parts;
    return MessageContent.fromParts(parts);
  }
  return MessageContent.fromText(String(json ?? ''));
}
