/**
 * Pure dominant-color extraction for `image.palette`. Operates on a raw
 * interleaved pixel buffer (RGB or RGBA), quantizes colors into a coarse grid,
 * accumulates the true average color per bucket, and returns the most frequent
 * buckets. No dependencies — unit-testable with synthetic buffers.
 */

export interface PaletteColor {
  readonly hex: string;
  readonly rgb: { r: number; g: number; b: number };
  readonly proportion: number;
}

function toHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

export function dominantColors(
  pixels: Uint8Array | Buffer,
  channels: number,
  topN: number,
  bins = 6,
): PaletteColor[] {
  if (channels < 3) throw new Error('Expected at least 3 channels (RGB).');
  const step = 256 / bins;
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  let total = 0;

  for (let i = 0; i + channels - 1 < pixels.length; i += channels) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    if (channels >= 4 && (pixels[i + 3] ?? 255) < 16) continue; // skip near-transparent
    const key =
      Math.floor(r / step) * bins * bins + Math.floor(g / step) * bins + Math.floor(b / step);
    const entry = buckets.get(key);
    if (entry) {
      entry.count++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
    total++;
  }

  if (total === 0) return [];
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, topN)
    .map((e) => {
      const r = e.r / e.count;
      const g = e.g / e.count;
      const b = e.b / e.count;
      return {
        hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
        rgb: { r: Math.round(r), g: Math.round(g), b: Math.round(b) },
        proportion: Math.round((e.count / total) * 10000) / 10000,
      };
    });
}
