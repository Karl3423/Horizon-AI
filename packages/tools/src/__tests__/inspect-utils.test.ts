import { describe, expect, it } from 'vitest';
import { hexdump, isProbablyText, sniffFileType } from '../files/inspect-utils.js';

describe('sniffFileType', () => {
  it('detects PNG, PDF, gzip, and zip', () => {
    expect(
      sniffFileType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).ext,
    ).toBe('png');
    expect(sniffFileType(new Uint8Array([0x25, 0x50, 0x44, 0x46])).mime).toBe('application/pdf');
    expect(sniffFileType(new Uint8Array([0x1f, 0x8b, 0x08])).ext).toBe('gz');
    expect(sniffFileType(new Uint8Array([0x50, 0x4b, 0x03, 0x04])).mime).toBe('application/zip');
  });

  it('detects RIFF subtypes', () => {
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46], 0);
    webp.set([0x57, 0x45, 0x42, 0x50], 8);
    expect(sniffFileType(webp).ext).toBe('webp');
  });

  it('falls back to octet-stream for unknown data', () => {
    expect(sniffFileType(new Uint8Array([0x01, 0x02, 0x03])).mime).toBe('application/octet-stream');
  });
});

describe('isProbablyText', () => {
  it('flags printable ascii as text', () => {
    expect(isProbablyText(new TextEncoder().encode('hello world\n'))).toBe(true);
  });
  it('flags data with NUL bytes as binary', () => {
    expect(isProbablyText(new Uint8Array([0x68, 0x00, 0x69]))).toBe(false);
  });
});

describe('hexdump', () => {
  it('renders offset, hex, and ascii gutter', () => {
    const dump = hexdump(new TextEncoder().encode('ABC'));
    expect(dump).toContain('00000000');
    expect(dump).toContain('41 42 43');
    expect(dump).toContain('|ABC|');
  });

  it('respects the maxBytes limit', () => {
    const dump = hexdump(new Uint8Array(64).fill(0x41), 16);
    expect(dump.split('\n')).toHaveLength(1);
  });
});
