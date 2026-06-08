import type { File } from '@horizon/domain';
import type { Actor } from '../use-case.js';

export const FilePolicy = {
  canRead(actor: Actor, file: File): boolean {
    if (file.isPublic) return true;
    return actor.role === 'admin' || actor.role === 'system' || actor.userId === file.ownerId;
  },
  canDelete(actor: Actor, file: File): boolean {
    return actor.role === 'admin' || actor.userId === file.ownerId;
  },
};
