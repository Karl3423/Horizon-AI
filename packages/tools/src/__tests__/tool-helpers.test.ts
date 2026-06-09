import { describe, expect, it } from 'vitest';
import { renderChart } from '../data/svg-chart.js';
import { blocksToHtml } from '../documents/html.tool.js';
import { planSplit } from '../documents/pdf-split.tool.js';
import { renderTemplate } from '../documents/template.tool.js';
import { gridLayout } from '../images/image-collage.tool.js';

describe('renderTemplate', () => {
  it('substitutes flat and nested placeholders', () => {
    const r = renderTemplate('Hi {{name}}, city {{addr.city}}', {
      name: 'Sam',
      addr: { city: 'NYC' },
    });
    expect(r.text).toBe('Hi Sam, city NYC');
    expect(r.replaced).toBe(2);
    expect(r.missing).toEqual([]);
  });
  it('keeps, blanks, or errors on missing vars', () => {
    expect(renderTemplate('{{x}}', {}, 'keep').text).toBe('{{x}}');
    expect(renderTemplate('{{x}}', {}, 'empty').text).toBe('');
    expect(() => renderTemplate('{{x}}', {}, 'error')).toThrow();
  });
});

describe('blocksToHtml', () => {
  it('renders blocks and escapes html', () => {
    const html = blocksToHtml([
      { type: 'heading', level: 2, text: 'Title <x>' },
      { type: 'bullets', items: ['a', 'b'] },
      { type: 'code', language: null, text: '1 < 2' },
    ]);
    expect(html).toContain('<h2>Title &lt;x&gt;</h2>');
    expect(html).toContain('<ul><li>a</li><li>b</li></ul>');
    expect(html).toContain('1 &lt; 2');
  });
});

describe('planSplit', () => {
  it('splits per page', () => {
    expect(planSplit(3, 'pages')).toEqual([[0], [1], [2]]);
  });
  it('extracts inclusive ranges (1-based) and clamps', () => {
    expect(
      planSplit(5, 'ranges', [
        { from: 2, to: 3 },
        { from: 4, to: 99 },
      ]),
    ).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
  it('throws when ranges missing or empty selection', () => {
    expect(() => planSplit(3, 'ranges')).toThrow();
    expect(() => planSplit(3, 'ranges', [{ from: 10, to: 12 }])).toThrow();
  });
});

describe('gridLayout', () => {
  it('computes canvas size and positions', () => {
    const l = gridLayout(3, 2, 100, 100, 10);
    expect(l.width).toBe(2 * 100 + 3 * 10);
    expect(l.height).toBe(2 * 100 + 3 * 10);
    expect(l.positions[0]).toEqual({ left: 10, top: 10 });
    expect(l.positions[2]).toEqual({ left: 10, top: 120 });
  });
});

describe('renderChart', () => {
  it('renders bar/line/pie SVG', () => {
    const data = [
      { label: 'a', value: 3 },
      { label: 'b', value: 6 },
    ];
    for (const type of ['bar', 'line', 'pie'] as const) {
      const svg = renderChart({ type, data, title: 'T' });
      expect(svg.startsWith('<?xml')).toBe(true);
      expect(svg).toContain('<svg');
      expect(svg).toContain('T');
    }
    expect(renderChart({ type: 'bar', data })).toContain('<rect');
  });
});
