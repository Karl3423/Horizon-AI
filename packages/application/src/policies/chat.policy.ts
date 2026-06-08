import type { Chat } from '@horizon/domain';
import type { Actor } from '../use-case.js';

export const ChatPolicy = {
  canRead(actor: Actor, chat: Chat): boolean {
    return actor.role === 'admin' || actor.role === 'system' || actor.userId === chat.ownerId;
  },
  canWrite(actor: Actor, chat: Chat): boolean {
    return this.canRead(actor, chat) && !chat.archived;
  },
  canDelete(actor: Actor, chat: Chat): boolean {
    return actor.role === 'admin' || actor.userId === chat.ownerId;
  },
};
