import { File } from '@horizon/domain';
import type { FileDto } from '@horizon/shared-types';
import {
  type AppError,
  type FileId,
  NotFoundError,
  type Result,
  type UserId,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { fileToDto } from '../../mappers/file.mapper.js';
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { FileRepositoryPort } from '../../ports/file.port.js';
import type { FileStoragePort } from '../../ports/storage.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface FinalizeUploadInput {
  readonly actor: Actor;
  readonly fileId: FileId;
  readonly storageKey: string;
  readonly name: string;
  readonly sha256: string;
}

export class FinalizeUploadUseCase implements UseCase<FinalizeUploadInput, FileDto> {
  constructor(
    private readonly storage: FileStoragePort,
    private readonly files: FileRepositoryPort,
    private readonly eventBus: EventBusPort,
  ) {}

  async execute(input: FinalizeUploadInput): Promise<Result<FileDto, AppError>> {
    try {
      const head = await this.storage.headObject(input.storageKey);
      if (!head) return err(new NotFoundError('Object', input.storageKey));
      const file = File.register({
        ownerId: input.actor.userId as UserId,
        name: input.name,
        mime: head.mime,
        sizeBytes: head.sizeBytes,
        sha256: input.sha256,
        storageKey: input.storageKey,
      });
      await this.files.save(file);
      await this.eventBus.publish(file.pullEvents());
      return ok(fileToDto(file));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
