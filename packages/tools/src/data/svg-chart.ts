/**
 * Dependency-free SVG chart renderer (bar / line / pie). Produces a
 * self-contained SVG string; the `data.chart.render` tool rasterizes it to
 * PNG with sharp when requested. Pure + unit-testable.
 */

export type ChartType = 'bar' | 'line' | 'pie';

export interface ChartPoint {
  readonly label: string;
  readonly value: number;
}

export interface ChartSpec {
  readonly type: ChartType;
  readonly data: ReadonlyArray<ChartPoint>;
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
  readonly palette?: ReadonlyArray<string>;
}

const DEFAULT_PALETTE = [
  '#2563eb',
  '#16a34a',
  '#f59e0b',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
];

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  const norm = v / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag;
}

export function renderChart(spec: ChartSpec): string {
  const width = spec.width ?? 640;
  const height = spec.height ?? 400;
  const palette = spec.palette && spec.palette.length > 0 ? spec.palette : DEFAULT_PALETTE;
  const color = (i: number): string => palette[i % palette.length]!;
  const titleH = spec.title ? 32 : 8;
  const body: string[] = [];

  body.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`);
  if (spec.title) {
    body.push(
      `<text x="${width / 2}" y="22" font-family="sans-serif" font-size="16" font-weight="bold" text-anchor="middle" fill="#111">${esc(spec.title)}</text>`,
    );
  }

  if (spec.type === 'pie') {
    body.push(renderPie(spec.data, width, height, titleH, color));
  } else {
    body.push(renderAxes(spec, width, height, titleH, color));
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${body.join('\n')}
</svg>`;
}

function renderAxes(
  spec: ChartSpec,
  width: number,
  height: number,
  titleH: number,
  color: (i: number) => string,
): string {
  const padL = 48;
  const padR = 16;
  const padB = 40;
  const plotW = width - padL - padR;
  const plotH = height - titleH - padB;
  const top = titleH;
  const max = niceMax(Math.max(0, ...spec.data.map((d) => d.value)));
  const parts: string[] = [];

  parts.push(`<line x1="${padL}" y1="${top}" x2="${padL}" y2="${top + plotH}" stroke="#999"/>`);
  parts.push(
    `<line x1="${padL}" y1="${top + plotH}" x2="${padL + plotW}" y2="${top + plotH}" stroke="#999"/>`,
  );
  for (let g = 0; g <= 4; g++) {
    const y = top + plotH - (plotH * g) / 4;
    const val = ((max * g) / 4).toString();
    parts.push(`<line x1="${padL}" y1="${y}" x2="${padL + plotW}" y2="${y}" stroke="#eee"/>`);
    parts.push(
      `<text x="${padL - 6}" y="${y + 4}" font-family="sans-serif" font-size="10" text-anchor="end" fill="#666">${esc(val)}</text>`,
    );
  }

  const n = spec.data.length || 1;
  if (spec.type === 'bar') {
    const slot = plotW / n;
    const bw = slot * 0.62;
    spec.data.forEach((d, i) => {
      const h = max > 0 ? (d.value / max) * plotH : 0;
      const x = padL + slot * i + (slot - bw) / 2;
      const y = top + plotH - h;
      parts.push(`<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${color(i)}"/>`);
      parts.push(
        `<text x="${x + bw / 2}" y="${top + plotH + 14}" font-family="sans-serif" font-size="10" text-anchor="middle" fill="#444">${esc(d.label)}</text>`,
      );
    });
  } else {
    const step = n > 1 ? plotW / (n - 1) : 0;
    const pts = spec.data.map((d, i) => {
      const x = padL + step * i;
      const y = top + plotH - (max > 0 ? (d.value / max) * plotH : 0);
      return { x, y, label: d.label };
    });
    parts.push(
      `<polyline fill="none" stroke="${color(0)}" stroke-width="2" points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}"/>`,
    );
    for (const p of pts) {
      parts.push(`<circle cx="${p.x}" cy="${p.y}" r="3" fill="${color(0)}"/>`);
      parts.push(
        `<text x="${p.x}" y="${top + plotH + 14}" font-family="sans-serif" font-size="10" text-anchor="middle" fill="#444">${esc(p.label)}</text>`,
      );
    }
  }
  return parts.join('\n');
}

function renderPie(
  data: ReadonlyArray<ChartPoint>,
  width: number,
  height: number,
  titleH: number,
  color: (i: number) => string,
): string {
  const cx = width * 0.36;
  const cy = titleH + (height - titleH) / 2;
  const r = Math.min(width * 0.32, (height - titleH) / 2 - 12);
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
  const parts: string[] = [];
  let angle = -Math.PI / 2;
  data.forEach((d, i) => {
    const frac = Math.max(0, d.value) / total;
    const next = angle + frac * 2 * Math.PI;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(next);
    const y2 = cy + r * Math.sin(next);
    const large = frac > 0.5 ? 1 : 0;
    parts.push(
      `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color(i)}"/>`,
    );
    const ly = titleH + 12 + i * 18;
    const lx = width * 0.72;
    parts.push(`<rect x="${lx}" y="${ly}" width="12" height="12" fill="${color(i)}"/>`);
    parts.push(
      `<text x="${lx + 18}" y="${ly + 10}" font-family="sans-serif" font-size="11" fill="#333">${esc(d.label)} (${(frac * 100).toFixed(0)}%)</text>`,
    );
    angle = next;
  });
  return parts.join('\n');
}
