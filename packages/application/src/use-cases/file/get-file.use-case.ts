import {
  err,
  ForbiddenError,
  NotFoundError,
  ok,
  type AppError,
  type FileId,
  type Result,
  toAppError,
} from '@horizon/shared-utils';
import type { FileDto } from '@horizon/shared-types';
import { fileToDto } from '../../mappers/file.mapper.js';
import type { FileRepositoryPort } from '../../ports/file.port.js';
import type { FileStoragePort } from '../../ports/storage.port.js';
import { FilePolicy } from '../../policies/file.policy.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface GetFileInput {
  readonly actor: Actor;
  readonly fileId: FileId;
  readonly withDownloadUrl?: boolean;
}

export class GetFileUseCase implements UseCase<GetFileInput, FileDto> {
  constructor(
    private readonly files: FileRepositoryPort,
    private readonly storage: FileStoragePort,
  ) {}

  async execute(input: GetFileInput): Promise<Result<FileDto, AppError>> {
    try {
      const file = await this.files.findById(input.fileId);
      if (!file) return err(new NotFoundError('File', input.fileId));
      if (!FilePolicy.canRead(input.actor, file)) {
        return err(new ForbiddenError('Cannot read this file'));
      }
      if (input.withDownloadUrl) {
        const signed = await this.storage.presignDownload({
          key: file.storageKey,
          expiresInSec: 900,
          asAttachmentName: file.name,
        });
        return ok(fileToDto(file, { downloadUrl: signed.url }));
      }
      return ok(fileToDto(file));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
