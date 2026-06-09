import { UpstreamError } from '@horizon/shared-utils';

/**
 * Image-generation provider for OpenAI's `gpt-image-1` model.
 *
 * Uses the REST `/v1/images/generations` and `/v1/images/edits` endpoints
 * directly (rather than the official OpenAI SDK) because the SDK's typings
 * around the unified images API still lag the real surface and we only
 * need a thin slice of it.
 */

export type ImageSize = '1024x1024' | '1024x1536' | '1536x1024' | 'auto';
export type ImageQuality = 'low' | 'medium' | 'high' | 'auto';
export type ImageBackground = 'transparent' | 'opaque' | 'auto';
export type ImageOutputFormat = 'png' | 'jpeg' | 'webp';

export interface ImageGenSpec {
  readonly prompt: string;
  readonly size?: ImageSize;
  readonly quality?: ImageQuality;
  readonly background?: ImageBackground;
  readonly n?: number;
  readonly outputFormat?: ImageOutputFormat;
  readonly signal?: AbortSignal;
}

/**
 * Edit / refinement spec. The model receives one or more reference images
 * plus a new natural-language instruction and produces a new image that
 * preserves the subject/composition of the reference(s) while applying
 * the requested change ("make it realistic", "remove background", …).
 */
export interface ImageEditSpec {
  readonly prompt: string;
  /** Reference image bytes. The first item is the primary reference. */
  readonly images: ReadonlyArray<{
    readonly bytes: Uint8Array;
    readonly mime: string;
    /** Optional file name; defaults to "image.png". */
    readonly filename?: string;
  }>;
  readonly size?: ImageSize;
  readonly quality?: ImageQuality;
  readonly background?: ImageBackground;
  readonly n?: number;
  readonly outputFormat?: ImageOutputFormat;
  readonly signal?: AbortSignal;
}

export interface ImageGenResultItem {
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ImageGenResult {
  readonly images: ReadonlyArray<ImageGenResultItem>;
  readonly model: string;
  readonly costUsd?: number;
}

export interface OpenAIImagesProviderConfig {
  readonly apiKey?: string;
  readonly model?: string;
  readonly baseURL?: string;
}

export class OpenAIImagesProvider {
  readonly id = 'openai-images' as const;
  readonly isConfigured: boolean;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseURL: string;

  constructor(cfg: OpenAIImagesProviderConfig) {
    this.isConfigured = !!cfg.apiKey;
    this.apiKey = cfg.apiKey ?? '';
    this.model = cfg.model ?? 'gpt-image-1';
    this.baseURL = cfg.baseURL ?? 'https://api.openai.com/v1';
  }

  async generate(spec: ImageGenSpec): Promise<ImageGenResult> {
    if (!this.isConfigured) {
      throw new UpstreamError(
        'openai-images',
        'OpenAI Images provider not configured (missing API key)',
      );
    }
    const n = Math.min(Math.max(spec.n ?? 1, 1), 4);
    const size = spec.size ?? '1024x1024';
    const quality = spec.quality ?? 'high';
    const outputFormat = spec.outputFormat ?? 'png';

    const body: Record<string, unknown> = {
      model: this.model,
      prompt: spec.prompt,
      n,
      size,
      quality,
      output_format: outputFormat,
    };
    if (spec.background) body.background = spec.background;

    const res = await fetch(`${this.baseURL}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
      ...(spec.signal && { signal: spec.signal }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new UpstreamError(
        'openai-images',
        `OpenAI Images API ${res.status}: ${text.slice(0, 500)}`,
      );
    }
    const json = (await res.json()) as {
      data?: ReadonlyArray<{ b64_json?: string; url?: string }>;
      usage?: { total_tokens?: number };
    };
    return this.parseImagesResponse(json, outputFormat, size);
  }

  /**
   * Edit / refine an existing image. Sends multipart/form-data to
   * `/v1/images/edits` with the reference image(s) attached.
   *
   * The OpenAI gpt-image-1 edits endpoint supports up to 16 input images
   * (we cap at 4 here to keep upload size manageable), preserves the
   * composition of the first reference, and applies the prompt as an
   * edit instruction.
   */
  async edit(spec: ImageEditSpec): Promise<ImageGenResult> {
    if (!this.isConfigured) {
      throw new UpstreamError(
        'openai-images',
        'OpenAI Images provider not configured (missing API key)',
      );
    }
    if (!spec.images || spec.images.length === 0) {
      throw new UpstreamError('openai-images', 'edit() requires at least one reference image');
    }
    const n = Math.min(Math.max(spec.n ?? 1, 1), 4);
    const size = spec.size ?? '1024x1024';
    const quality = spec.quality ?? 'high';
    const outputFormat = spec.outputFormat ?? 'png';

    const form = new FormData();
    form.set('model', this.model);
    form.set('prompt', spec.prompt);
    form.set('n', String(n));
    form.set('size', size);
    form.set('quality', quality);
    form.set('output_format', outputFormat);
    if (spec.background) form.set('background', spec.background);

    const refs = spec.images.slice(0, 4);
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i]!;
      const filename = ref.filename ?? `image_${i + 1}.${extFromMime(ref.mime)}`;
      // The Web FormData/Blob spec used by Node's global fetch accepts
      // ArrayBuffer-backed parts. The library tsconfig omits DOM lib, so
      // we widen the constructor argument to satisfy the structural type.
      const BlobCtor = Blob as unknown as new (
        parts: ReadonlyArray<ArrayBuffer | ArrayBufferView | string>,
        options?: { type?: string },
      ) => Blob;
      const blob = new BlobCtor([ref.bytes], { type: ref.mime });
      form.append('image[]', blob, filename);
    }

    const res = await fetch(`${this.baseURL}/images/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: form,
      ...(spec.signal && { signal: spec.signal }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new UpstreamError(
        'openai-images',
        `OpenAI Images Edit API ${res.status}: ${text.slice(0, 500)}`,
      );
    }
    const json = (await res.json()) as {
      data?: ReadonlyArray<{ b64_json?: string; url?: string }>;
    };
    return this.parseImagesResponse(json, outputFormat, size);
  }

  private async parseImagesResponse(
    json: { data?: ReadonlyArray<{ b64_json?: string; url?: string }> },
    outputFormat: ImageOutputFormat,
    size: ImageSize,
  ): Promise<ImageGenResult> {
    const data = json.data ?? [];
    if (data.length === 0) {
      throw new UpstreamError('openai-images', 'OpenAI Images API returned no images');
    }
    const mime = mimeFor(outputFormat);
    const [w, h] = parseSize(size);
    const items: ImageGenResultItem[] = [];
    for (const d of data) {
      if (d.b64_json) {
        items.push({
          bytes: base64ToBytes(d.b64_json),
          mime,
          ...(w && h && { width: w, height: h }),
        });
        continue;
      }
      if (d.url) {
        const r = await fetch(d.url);
        if (!r.ok)
          throw new UpstreamError('openai-images', `Failed to fetch image URL: ${r.status}`);
        const buf = new Uint8Array(await r.arrayBuffer());
        items.push({ bytes: buf, mime, ...(w && h && { width: w, height: h }) });
      }
    }
    return { images: items, model: this.model };
  }
}

function mimeFor(fmt: ImageOutputFormat): string {
  switch (fmt) {
    case 'png':
      return 'image/png';
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
  }
}

function parseSize(size: ImageSize): [number | null, number | null] {
  if (size === 'auto') return [null, null];
  const [w, h] = size.split('x').map((s) => Number.parseInt(s, 10));
  return [Number.isFinite(w) ? w! : null, Number.isFinite(h) ? h! : null];
}

function base64ToBytes(b64: string): Uint8Array {
  const buf = Buffer.from(b64, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

function extFromMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  return 'png';
}
