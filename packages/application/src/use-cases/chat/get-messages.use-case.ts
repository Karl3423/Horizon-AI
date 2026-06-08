import {
  err,
  ForbiddenError,
  NotFoundError,
  ok,
  type AppError,
  type ChatId,
  type Result,
  toAppError,
} from '@horizon/shared-utils';
import type { MessageDto } from '@horizon/shared-types';
import { messageToDto } from '../../mappers/chat.mapper.js';
import type { ChatRepositoryPort, MessageRepositoryPort } from '../../ports/chat.port.js';
import { ChatPolicy } from '../../policies/chat.policy.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface GetMessagesInput {
  readonly actor: Actor;
  readonly chatId: ChatId;
  readonly limit?: number;
  readonly cursor?: string;
}

export class GetMessagesUseCase implements UseCase<GetMessagesInput, MessageDto[]> {
  constructor(
    private readonly chats: ChatRepositoryPort,
    private readonly messages: MessageRepositoryPort,
  ) {}

  async execute(input: GetMessagesInput): Promise<Result<MessageDto[], AppError>> {
    try {
      const chat = await this.chats.findById(input.chatId);
      if (!chat) return err(new NotFoundError('Chat', input.chatId));
      if (!ChatPolicy.canRead(input.actor, chat)) {
        return err(new ForbiddenError('Cannot read this chat'));
      }
      const list = await this.messages.listForChat(input.chatId, {
        ...(input.limit !== undefined && { limit: input.limit }),
        ...(input.cursor !== undefined && { cursor: input.cursor }),
      });
      return ok(list.map(messageToDto));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
