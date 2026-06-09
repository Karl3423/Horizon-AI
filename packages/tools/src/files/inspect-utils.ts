/**
 * Pure file-inspection helpers for `files.inspect`: magic-byte file-type
 * sniffing, a classic hexdump renderer, and a printable-text heuristic.
 * No dependencies, fully unit-testable.
 */

export interface FileType {
  readonly mime: string;
  readonly ext: string;
  readonly kind: string;
}

interface Signature {
  readonly offset: number;
  readonly bytes: number[];
  readonly type: FileType;
}

function asciiBytes(s: string): number[] {
  return [...s].map((c) => c.charCodeAt(0));
}

const SIGNATURES: ReadonlyArray<Signature> = [
  {
    offset: 0,
    bytes: asciiBytes('%PDF'),
    type: { mime: 'application/pdf', ext: 'pdf', kind: 'PDF document' },
  },
  {
    offset: 0,
    bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    type: { mime: 'image/png', ext: 'png', kind: 'PNG image' },
  },
  {
    offset: 0,
    bytes: [0xff, 0xd8, 0xff],
    type: { mime: 'image/jpeg', ext: 'jpg', kind: 'JPEG image' },
  },
  {
    offset: 0,
    bytes: asciiBytes('GIF8'),
    type: { mime: 'image/gif', ext: 'gif', kind: 'GIF image' },
  },
  { offset: 0, bytes: [0x42, 0x4d], type: { mime: 'image/bmp', ext: 'bmp', kind: 'BMP image' } },
  {
    offset: 0,
    bytes: [0x49, 0x49, 0x2a, 0x00],
    type: { mime: 'image/tiff', ext: 'tiff', kind: 'TIFF image' },
  },
  {
    offset: 0,
    bytes: [0x4d, 0x4d, 0x00, 0x2a],
    type: { mime: 'image/tiff', ext: 'tiff', kind: 'TIFF image' },
  },
  {
    offset: 0,
    bytes: [0x1f, 0x8b],
    type: { mime: 'application/gzip', ext: 'gz', kind: 'gzip archive' },
  },
  {
    offset: 0,
    bytes: [0x42, 0x5a, 0x68],
    type: { mime: 'application/x-bzip2', ext: 'bz2', kind: 'bzip2 archive' },
  },
  {
    offset: 0,
    bytes: [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c],
    type: { mime: 'application/x-7z-compressed', ext: '7z', kind: '7-Zip archive' },
  },
  {
    offset: 0,
    bytes: [0x50, 0x4b, 0x03, 0x04],
    type: { mime: 'application/zip', ext: 'zip', kind: 'ZIP archive (or OOXML/EPUB)' },
  },
  {
    offset: 0,
    bytes: asciiBytes('OggS'),
    type: { mime: 'audio/ogg', ext: 'ogg', kind: 'Ogg container' },
  },
  {
    offset: 0,
    bytes: asciiBytes('ID3'),
    type: { mime: 'audio/mpeg', ext: 'mp3', kind: 'MP3 audio (ID3)' },
  },
  {
    offset: 0,
    bytes: [0x7f, 0x45, 0x4c, 0x46],
    type: { mime: 'application/x-elf', ext: 'elf', kind: 'ELF executable' },
  },
  {
    offset: 0,
    bytes: [0x00, 0x61, 0x73, 0x6d],
    type: { mime: 'application/wasm', ext: 'wasm', kind: 'WebAssembly module' },
  },
  {
    offset: 0,
    bytes: [0xca, 0xfe, 0xba, 0xbe],
    type: { mime: 'application/java-vm', ext: 'class', kind: 'Java class file' },
  },
];

function matchesAt(bytes: Uint8Array, sig: Signature): boolean {
  if (bytes.length < sig.offset + sig.bytes.length) return false;
  for (let i = 0; i < sig.bytes.length; i++) {
    if (bytes[sig.offset + i] !== sig.bytes[i]) return false;
  }
  return true;
}

const UNKNOWN: FileType = {
  mime: 'application/octet-stream',
  ext: 'bin',
  kind: 'unknown / binary data',
};

export function sniffFileType(bytes: Uint8Array): FileType {
  // RIFF containers (WAV/WEBP/AVI) need a secondary tag at offset 8.
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    const tag = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
    if (tag === 'WEBP') return { mime: 'image/webp', ext: 'webp', kind: 'WebP image' };
    if (tag === 'WAVE') return { mime: 'audio/wav', ext: 'wav', kind: 'WAV audio' };
    if (tag === 'AVI ') return { mime: 'video/x-msvideo', ext: 'avi', kind: 'AVI video' };
  }
  for (const sig of SIGNATURES) {
    if (matchesAt(bytes, sig)) return sig.type;
  }
  return UNKNOWN;
}

/** Heuristic: treat as text if the sample has no NUL bytes and is mostly
 * printable / common whitespace. */
export function isProbablyText(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  let printable = 0;
  for (const b of bytes) {
    if (b === 0) return false;
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126) || b >= 128) printable++;
  }
  return printable / bytes.length > 0.85;
}

/** Render a classic hexdump (offset | 16 hex bytes | ASCII gutter). */
export function hexdump(bytes: Uint8Array, maxBytes = 256): string {
  const len = Math.min(bytes.length, maxBytes);
  const lines: string[] = [];
  for (let off = 0; off < len; off += 16) {
    const slice = bytes.subarray(off, Math.min(off + 16, len));
    const hexParts: string[] = [];
    let ascii = '';
    for (let i = 0; i < 16; i++) {
      if (i < slice.length) {
        const b = slice[i]!;
        hexParts.push(b.toString(16).padStart(2, '0'));
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      } else {
        hexParts.push('  ');
      }
      if (i === 7) hexParts.push('');
    }
    const offsetHex = off.toString(16).padStart(8, '0');
    lines.push(`${offsetHex}  ${hexParts.join(' ').trimEnd().padEnd(48, ' ')}  |${ascii}|`);
  }
  return lines.join('\n');
}
