import type { ChatDto } from '@horizon/shared-types';
import {
  type AppError,
  type Result,
  type UserId,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { chatToDto } from '../../mappers/chat.mapper.js';
import type { ChatRepositoryPort } from '../../ports/chat.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface ListChatsInput {
  readonly actor: Actor;
  readonly limit?: number;
  readonly cursor?: string;
}

export class ListChatsUseCase implements UseCase<ListChatsInput, ChatDto[]> {
  constructor(private readonly chats: ChatRepositoryPort) {}

  async execute(input: ListChatsInput): Promise<Result<ChatDto[], AppError>> {
    try {
      const list = await this.chats.listForUser(input.actor.userId as UserId, {
        ...(input.limit !== undefined && { limit: input.limit }),
        ...(input.cursor !== undefined && { cursor: input.cursor }),
      });
      return ok(list.map(chatToDto));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
