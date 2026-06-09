/**
 * Zip-bomb / decompression-limit guard for archive-extracting tools.
 * Tracks running totals across entries and throws once any configured limit
 * (entry count, total uncompressed bytes, per-entry bytes, or compression
 * ratio) is exceeded.
 */

export class DecompressionLimitError extends Error {
  constructor(
    public readonly limit: 'entries' | 'totalBytes' | 'entryBytes' | 'ratio',
    message: string,
  ) {
    super(message);
    this.name = 'DecompressionLimitError';
  }
}

export interface DecompressionLimits {
  readonly maxEntries?: number;
  readonly maxTotalBytes?: number;
  readonly maxEntryBytes?: number;
  /** Max allowed uncompressed/compressed ratio. Requires `compressedSize`. */
  readonly maxRatio?: number;
}

export const DEFAULT_DECOMPRESSION_LIMITS: Required<DecompressionLimits> = {
  maxEntries: 10_000,
  maxTotalBytes: 1_000_000_000, // 1 GB
  maxEntryBytes: 200_000_000, // 200 MB
  maxRatio: 200,
};

export class DecompressionGuard {
  private readonly limits: Required<DecompressionLimits>;
  private entries = 0;
  private totalBytes = 0;

  constructor(
    limits: DecompressionLimits = {},
    private readonly compressedSize?: number,
  ) {
    this.limits = { ...DEFAULT_DECOMPRESSION_LIMITS, ...limits };
  }

  /** Account for one extracted entry of `uncompressedBytes`. Throws on breach. */
  addEntry(uncompressedBytes: number, name?: string): void {
    const label = name ? ` (entry "${name}")` : '';
    this.entries += 1;
    if (this.entries > this.limits.maxEntries) {
      throw new DecompressionLimitError(
        'entries',
        `Too many entries: exceeds ${this.limits.maxEntries}${label}`,
      );
    }
    if (uncompressedBytes > this.limits.maxEntryBytes) {
      throw new DecompressionLimitError(
        'entryBytes',
        `Entry too large: ${uncompressedBytes} > ${this.limits.maxEntryBytes}${label}`,
      );
    }
    this.totalBytes += uncompressedBytes;
    if (this.totalBytes > this.limits.maxTotalBytes) {
      throw new DecompressionLimitError(
        'totalBytes',
        `Total uncompressed size ${this.totalBytes} exceeds ${this.limits.maxTotalBytes}${label}`,
      );
    }
    if (
      this.compressedSize !== undefined &&
      this.compressedSize > 0 &&
      this.totalBytes / this.compressedSize > this.limits.maxRatio
    ) {
      throw new DecompressionLimitError(
        'ratio',
        `Compression ratio ${(this.totalBytes / this.compressedSize).toFixed(1)} exceeds ${this.limits.maxRatio}${label}`,
      );
    }
  }

  get stats(): { entries: number; totalBytes: number } {
    return { entries: this.entries, totalBytes: this.totalBytes };
  }
}
