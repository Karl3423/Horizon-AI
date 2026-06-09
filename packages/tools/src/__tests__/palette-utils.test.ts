import { describe, expect, it } from 'vitest';
import { dominantColors } from '../images/palette-utils.js';

describe('dominantColors', () => {
  it('finds the dominant color in a mostly-red RGB buffer', () => {
    // 4 pixels: 3 red, 1 blue (RGB, 3 channels)
    const pixels = new Uint8Array([255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0, 255]);
    const colors = dominantColors(pixels, 3, 2);
    expect(colors[0]?.hex).toBe('#ff0000');
    expect(colors[0]?.proportion).toBeCloseTo(0.75, 2);
    expect(colors[1]?.hex).toBe('#0000ff');
  });

  it('skips near-transparent pixels in RGBA buffers', () => {
    // red opaque, then transparent green
    const pixels = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 0]);
    const colors = dominantColors(pixels, 4, 4);
    expect(colors).toHaveLength(1);
    expect(colors[0]?.hex).toBe('#ff0000');
  });

  it('throws on fewer than 3 channels', () => {
    expect(() => dominantColors(new Uint8Array([0, 1]), 2, 1)).toThrow(/channels/);
  });
});
