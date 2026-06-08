import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FileStoragePort, SignedUrl } from '@horizon/application';
import { NotFoundError, UpstreamError } from '@horizon/shared-utils';

export interface S3Config {
  readonly endpoint: string;
  readonly region: string;
  readonly accessKey: string;
  readonly secretKey: string;
  readonly bucket: string;
  readonly forcePathStyle: boolean;
}

export class S3FileStorage implements FileStoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(cfg: S3Config) {
    this.bucket = cfg.bucket;
    this.client = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      credentials: { accessKeyId: cfg.accessKey, secretAccessKey: cfg.secretKey },
      forcePathStyle: cfg.forcePathStyle,
    });
  }

  async presignUpload(input: {
    key: string;
    mime: string;
    maxSizeBytes: number;
    expiresInSec?: number;
  }): Promise<SignedUrl> {
    const expires = input.expiresInSec ?? 900;
    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: input.key,
      Conditions: [
        ['content-length-range', 0, input.maxSizeBytes],
        ['eq', '$Content-Type', input.mime],
      ],
      Fields: { 'Content-Type': input.mime },
      Expires: expires,
    });
    return {
      url,
      fields,
      expiresAt: new Date(Date.now() + expires * 1000),
    };
  }

  async presignDownload(input: {
    key: string;
    expiresInSec?: number;
    asAttachmentName?: string;
  }): Promise<SignedUrl> {
    const expires = input.expiresInSec ?? 900;
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: input.key,
      ...(input.asAttachmentName && {
        ResponseContentDisposition: `attachment; filename="${encodeURIComponent(
          input.asAttachmentName,
        )}"`,
      }),
    });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: expires });
    return { url, expiresAt: new Date(Date.now() + expires * 1000) };
  }

  async putObject(input: {
    key: string;
    body: Buffer | Readable;
    mime: string;
    metadata?: Record<string, string>;
  }): Promise<{ etag: string; sizeBytes: number; sha256: string }> {
    const buffer = input.body instanceof Buffer ? input.body : await streamToBuffer(input.body);
    const sha = createHash('sha256').update(buffer).digest('hex');
    try {
      const res = await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.key,
          Body: buffer,
          ContentType: input.mime,
          Metadata: input.metadata,
          ChecksumSHA256: Buffer.from(sha, 'hex').toString('base64'),
        }),
      );
      return {
        etag: (res.ETag ?? '').replace(/"/g, ''),
        sizeBytes: buffer.length,
        sha256: sha,
      };
    } catch (e) {
      throw new UpstreamError('s3', 'putObject failed', e);
    }
  }

  async getObject(key: string): Promise<{ body: Readable; mime: string; sizeBytes: number }> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!res.Body) throw new NotFoundError('Object', key);
      return {
        body: res.Body as Readable,
        mime: res.ContentType ?? 'application/octet-stream',
        sizeBytes: Number(res.ContentLength ?? 0),
      };
    } catch (e) {
      if (e instanceof NotFoundError) throw e;
      throw new UpstreamError('s3', 'getObject failed', e);
    }
  }

  async headObject(key: string): Promise<{ mime: string; sizeBytes: number } | null> {
    try {
      const res = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return {
        mime: res.ContentType ?? 'application/octet-stream',
        sizeBytes: Number(res.ContentLength ?? 0),
      };
    } catch (e) {
      const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        return null;
      }
      throw new UpstreamError('s3', 'headObject failed', e);
    }
  }

  async deleteObject(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (e) {
      throw new UpstreamError('s3', 'deleteObject failed', e);
    }
  }
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
