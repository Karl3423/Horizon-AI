/**
 * Pure UUID generators for `data.uuid`. v4 delegates to the platform CSPRNG;
 * v7 is implemented per the RFC 9562 layout (48-bit big-endian Unix-ms
 * timestamp + version/variant bits + random) so generated ids sort by
 * creation time. No external dependencies.
 */
import { randomBytes, randomUUID } from 'node:crypto';

export type UuidVersion = 'v4' | 'v7';

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  return s;
}

function formatUuid(bytes: Uint8Array): string {
  const h = toHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function uuidV4(): string {
  return randomUUID();
}

export function uuidV7(now: number = Date.now(), rnd: Uint8Array = randomBytes(10)): string {
  const bytes = new Uint8Array(16);
  const ts = Math.floor(now);
  bytes[0] = Math.floor(ts / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ts / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(ts / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(ts / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(ts / 2 ** 8) & 0xff;
  bytes[5] = ts % 256;
  for (let i = 0; i < 10; i++) bytes[6 + i] = rnd[i] ?? 0;
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return formatUuid(bytes);
}

export function generateUuids(version: UuidVersion, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(version === 'v7' ? uuidV7() : uuidV4());
  }
  return out;
}
