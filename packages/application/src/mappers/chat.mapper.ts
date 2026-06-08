import type { Chat, Message } from '@horizon/domain';
import type { ChatDto, MessageDto } from '@horizon/shared-types';

export function chatToDto(chat: Chat): ChatDto {
  return {
    id: chat.id,
    ownerId: chat.ownerId,
    title: chat.title,
    createdAt: (chat as unknown as { props: { createdAt: Date } }).props.createdAt.toISOString(),
    updatedAt: (chat as unknown as { props: { updatedAt: Date } }).props.updatedAt.toISOString(),
    lastMessageAt: chat.lastMessageAt ? chat.lastMessageAt.toISOString() : null,
  };
}

export function messageToDto(msg: Message): MessageDto {
  return {
    id: msg.id,
    chatId: msg.props.chatId,
    role: msg.props.role,
    content: msg.props.content.parts as MessageDto['content'],
    createdAt: msg.props.createdAt.toISOString(),
    taskId: msg.props.taskId,
  };
}
