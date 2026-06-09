import type { FileId, UserId } from '@horizon/shared-utils';
import type { DomainEvent } from '../shared/domain-event.js';

export type FileUploaded = DomainEvent<{
  fileId: FileId;
  ownerId: UserId;
  mime: string;
  sizeBytes: number;
}>;
