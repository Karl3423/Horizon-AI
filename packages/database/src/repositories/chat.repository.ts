import type { Prisma, PrismaClient } from '../client.js';

export class ChatRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findById(id: string) {
    return this.prisma.chat.findUnique({ where: { id } });
  }

  listForUser(userId: string, opts: { limit?: number; cursor?: string } = {}) {
    return this.prisma.chat.findMany({
      where: { ownerId: userId, archived: false },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: opts.limit ?? 20,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
    });
  }

  create(data: { id: string; ownerId: string; title: string }) {
    return this.prisma.chat.create({ data });
  }

  updateTitle(id: string, title: string) {
    return this.prisma.chat.update({ where: { id }, data: { title } });
  }

  archive(id: string) {
    return this.prisma.chat.update({ where: { id }, data: { archived: true } });
  }

  delete(id: string) {
    return this.prisma.chat.delete({ where: { id } });
  }

  touchLastMessage(id: string, at: Date) {
    return this.prisma.chat.update({
      where: { id },
      data: { lastMessageAt: at },
    });
  }
}

export class MessageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: {
    id: string;
    chatId: string;
    role: 'user' | 'assistant' | 'system' | 'tool';
    content: Prisma.JsonValue;
    taskId?: string | null;
    attachmentFileIds?: string[];
  }) {
    return this.prisma.message.create({
      data: {
        id: data.id,
        chatId: data.chatId,
        role: data.role,
        content: data.content as Prisma.InputJsonValue,
        taskId: data.taskId ?? null,
        attachments: data.attachmentFileIds?.length
          ? {
              create: data.attachmentFileIds.map((fileId) => ({ fileId })),
            }
          : undefined,
      },
      include: { attachments: { include: { file: true } } },
    });
  }

  listForChat(chatId: string, opts: { limit?: number; cursor?: string } = {}) {
    return this.prisma.message.findMany({
      where: { chatId },
      orderBy: { createdAt: 'asc' },
      take: opts.limit ?? 50,
      ...(opts.cursor && { cursor: { id: opts.cursor }, skip: 1 }),
      include: { attachments: { include: { file: true } } },
    });
  }

  countForChat(chatId: string) {
    return this.prisma.message.count({ where: { chatId } });
  }
}
