import type { File } from '@horizon/domain';
import type { FileDto } from '@horizon/shared-types';

export function fileToDto(file: File, opts: { downloadUrl?: string } = {}): FileDto {
  return {
    id: file.id,
    ownerId: file.ownerId,
    name: file.name,
    mime: file.mime,
    sizeBytes: file.sizeBytes,
    sha256: file.sha256,
    createdAt: file.createdAt.toISOString(),
    ...(opts.downloadUrl && { downloadUrl: opts.downloadUrl }),
  };
}
