export const KB = 1024;
export const MB = 1024 * KB;
export const GB = 1024 * MB;

export function parseSize(spec: string): number {
  const m = /^([0-9]+(?:\.[0-9]+)?)\s*(B|KB|MB|GB|KiB|MiB|GiB)$/i.exec(spec.trim());
  if (!m) throw new Error(`Invalid size spec: ${spec}`);
  const n = Number(m[1]);
  const unit = (m[2] ?? 'B').toUpperCase();
  switch (unit) {
    case 'B':
      return n;
    case 'KB':
    case 'KIB':
      return n * KB;
    case 'MB':
    case 'MIB':
      return n * MB;
    case 'GB':
    case 'GIB':
      return n * GB;
    default:
      throw new Error(`Unknown unit: ${unit}`);
  }
}

export function formatSize(bytes: number): string {
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(2)} MB`;
  if (bytes >= KB) return `${(bytes / KB).toFixed(2)} KB`;
  return `${bytes} B`;
}
