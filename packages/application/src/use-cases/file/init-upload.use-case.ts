import {
  err,
  newFileId,
  ok,
  type AppError,
  type Result,
  toAppError,
} from '@horizon/shared-utils';
import type { UploadInitResponse } from '@horizon/shared-types';
import type { FileStoragePort } from '../../ports/storage.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface InitUploadInput {
  readonly actor: Actor;
  readonly name: string;
  readonly mime: string;
  readonly sizeBytes: number;
}

export class InitUploadUseCase implements UseCase<InitUploadInput, UploadInitResponse> {
  constructor(private readonly storage: FileStoragePort) {}

  async execute(input: InitUploadInput): Promise<Result<UploadInitResponse, AppError>> {
    try {
      const fileId = newFileId();
      const key = `uploads/${input.actor.userId}/${fileId}/${encodeURIComponent(input.name)}`;
      const signed = await this.storage.presignUpload({
        key,
        mime: input.mime,
        maxSizeBytes: input.sizeBytes,
        expiresInSec: 900,
      });
      return ok({
        fileId,
        uploadUrl: signed.url,
        ...(signed.fields && { fields: signed.fields }),
      });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
