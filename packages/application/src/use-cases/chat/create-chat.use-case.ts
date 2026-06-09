import { Chat } from '@horizon/domain';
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
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface CreateChatInput {
  readonly actor: Actor;
  readonly title?: string;
}

export class CreateChatUseCase implements UseCase<CreateChatInput, ChatDto> {
  constructor(
    private readonly chats: ChatRepositoryPort,
    private readonly eventBus: EventBusPort,
  ) {}

  async execute(input: CreateChatInput): Promise<Result<ChatDto, AppError>> {
    try {
      const chat = Chat.create({
        ownerId: input.actor.userId as UserId,
        ...(input.title && { title: input.title }),
      });
      await this.chats.save(chat);
      await this.eventBus.publish(chat.pullEvents());
      return ok(chatToDto(chat));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
