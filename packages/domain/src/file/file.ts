import { newFileId, newNanoId, type FileId, type UserId } from '@horizon/shared-utils';
import { AggregateRoot } from '../shared/aggregate-root.js';
import { createDomainEvent } from '../shared/domain-event.js';
import { DomainError } from '../errors.js';

export interface FileProps {
  readonly ownerId: UserId;
  readonly name: string;
  readonly mime: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly storageKey: string;
  readonly isPublic: boolean;
  readonly createdAt: Date;
}

const SHA256_RE = /^[0-9a-f]{64}$/i;
const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024; // 5 GiB hard cap

export class File extends AggregateRoot<FileId> {
  private constructor(
    id: FileId,
    private props: FileProps,
  ) {
    super(id);
  }

  static register(input: {
    ownerId: UserId;
    name: string;
    mime: string;
    sizeBytes: number;
    sha256: string;
    storageKey: string;
    isPublic?: boolean;
  }): File {
    if (input.sizeBytes < 0 || input.sizeBytes > MAX_FILE_SIZE) {
      throw new DomainError(`File size out of range (0–${MAX_FILE_SIZE})`);
    }
    if (!SHA256_RE.test(input.sha256)) {
      throw new DomainError('sha256 must be 64 hex characters');
    }
    if (input.name.length === 0 || input.name.length > 255) {
      throw new DomainError('File name must be 1–255 characters');
    }
    const id = newFileId();
    const file = new File(id, {
      ownerId: input.ownerId,
      name: input.name,
      mime: input.mime,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256.toLowerCase(),
      storageKey: input.storageKey,
      isPublic: input.isPublic ?? false,
      createdAt: new Date(),
    });
    file.addEvent(
      createDomainEvent(
        'file.uploaded',
        id,
        {
          fileId: id,
          ownerId: input.ownerId,
          mime: input.mime,
          sizeBytes: input.sizeBytes,
        },
        newNanoId(),
      ),
    );
    return file;
  }

  static restore(id: FileId, props: FileProps): File {
    return new File(id, props);
  }

  get ownerId(): UserId {
    return this.props.ownerId;
  }
  get name(): string {
    return this.props.name;
  }
  get mime(): string {
    return this.props.mime;
  }
  get sizeBytes(): number {
    return this.props.sizeBytes;
  }
  get sha256(): string {
    return this.props.sha256;
  }
  get storageKey(): string {
    return this.props.storageKey;
  }
  get isPublic(): boolean {
    return this.props.isPublic;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
}
