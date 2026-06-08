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
import type { ChatRepositoryPort } from '../../ports/chat.port.js';
import { ChatPolicy } from '../../policies/chat.policy.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface DeleteChatInput {
  readonly actor: Actor;
  readonly chatId: ChatId;
}

export interface DeleteChatOutput {
  readonly ok: true;
}

/**
 * Delete a chat. Prisma cascades to messages, tasks and attached files,
 * so we only need to authorise and call the port. We do NOT publish a
 * domain event yet — add one when the FE wants live deletion broadcasts.
 */
export class DeleteChatUseCase implements UseCase<DeleteChatInput, DeleteChatOutput> {
  constructor(private readonly chats: ChatRepositoryPort) {}

  async execute(input: DeleteChatInput): Promise<Result<DeleteChatOutput, AppError>> {
    try {
      const chat = await this.chats.findById(input.chatId);
      if (!chat) return err(new NotFoundError('Chat', input.chatId));
      if (!ChatPolicy.canDelete(input.actor, chat)) {
        return err(new ForbiddenError('Cannot delete this chat'));
      }
      await this.chats.delete(input.chatId);
      return ok({ ok: true });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
