import { fileTypeFromBuffer } from 'file-type';

/**
 * MIME-detection by magic bytes — never trust the client-provided
 * Content-Type for security decisions.
 */
export async function detectMime(buffer: Buffer): Promise<{ mime: string; ext: string | null }> {
  const detected = await fileTypeFromBuffer(buffer);
  if (detected) return { mime: detected.mime, ext: detected.ext };
  if (isProbablyText(buffer)) return { mime: 'text/plain', ext: 'txt' };
  return { mime: 'application/octet-stream', ext: null };
}

function isProbablyText(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  let printable = 0;
  for (const b of sample) {
    if ((b >= 9 && b <= 13) || (b >= 32 && b < 127)) printable++;
  }
  return sample.length > 0 && printable / sample.length > 0.9;
}

const DANGEROUS_MIMES = new Set([
  'application/x-msdownload',
  'application/x-executable',
  'application/x-sharedlib',
]);

export function isDangerousMime(mime: string): boolean {
  return DANGEROUS_MIMES.has(mime);
}
