import type { ChatDto } from '@horizon/shared-types';
import {
  type AppError,
  type ChatId,
  ForbiddenError,
  NotFoundError,
  type Result,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { chatToDto } from '../../mappers/chat.mapper.js';
import { ChatPolicy } from '../../policies/chat.policy.js';
import type { ChatRepositoryPort } from '../../ports/chat.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface RenameChatInput {
  readonly actor: Actor;
  readonly chatId: ChatId;
  readonly title: string;
}

/**
 * Rename a chat. The Domain entity trims, enforces a max length of 120
 * characters and rejects empty titles via DomainError; we surface those
 * as 400/422 via toAppError.
 */
export class RenameChatUseCase implements UseCase<RenameChatInput, ChatDto> {
  constructor(private readonly chats: ChatRepositoryPort) {}

  async execute(input: RenameChatInput): Promise<Result<ChatDto, AppError>> {
    try {
      const chat = await this.chats.findById(input.chatId);
      if (!chat) return err(new NotFoundError('Chat', input.chatId));
      if (!ChatPolicy.canWrite(input.actor, chat)) {
        return err(new ForbiddenError('Cannot rename this chat'));
      }
      chat.rename(input.title);
      await this.chats.save(chat);
      return ok(chatToDto(chat));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
