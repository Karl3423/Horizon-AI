import type { DomainEvent } from '../shared/domain-event.js';
import type { FileId, UserId } from '@horizon/shared-utils';

export type FileUploaded = DomainEvent<{
  fileId: FileId;
  ownerId: UserId;
  mime: string;
  sizeBytes: number;
}>;
