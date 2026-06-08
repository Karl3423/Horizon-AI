import {
  err,
  ok,
  type AppError,
  type Result,
  toAppError,
  type UserId,
} from '@horizon/shared-utils';
import type { FileDto } from '@horizon/shared-types';
import { fileToDto } from '../../mappers/file.mapper.js';
import type { FileRepositoryPort, FileSourceFilter } from '../../ports/file.port.js';
import type { Actor, UseCase } from '../../use-case.js';

export interface ListFilesInput {
  readonly actor: Actor;
  readonly limit?: number;
  readonly cursor?: string;
  readonly source?: FileSourceFilter;
}

export class ListFilesUseCase implements UseCase<ListFilesInput, FileDto[]> {
  constructor(private readonly files: FileRepositoryPort) {}

  async execute(input: ListFilesInput): Promise<Result<FileDto[], AppError>> {
    try {
      const list = await this.files.listForUser(input.actor.userId as UserId, {
        ...(input.limit !== undefined && { limit: input.limit }),
        ...(input.cursor !== undefined && { cursor: input.cursor }),
        ...(input.source !== undefined && { source: input.source }),
      });
      return ok(list.map((f) => fileToDto(f)));
    } catch (e) {
      return err(toAppError(e));
    }
  }
}
