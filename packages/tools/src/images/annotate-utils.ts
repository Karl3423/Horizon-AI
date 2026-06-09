/**
 * Pure SVG-overlay builder for `image.annotate`. Produces an SVG document the
 * same size as the target image containing the requested boxes, arrows and text
 * labels, ready to composite over the image with sharp. No dependencies.
 */

export interface BoxShape {
  readonly type: 'box';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color?: string;
  readonly strokeWidth?: number;
  readonly fill?: string;
}

export interface ArrowShape {
  readonly type: 'arrow';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly color?: string;
  readonly strokeWidth?: number;
}

export interface TextShape {
  readonly type: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly color?: string;
  readonly fontSize?: number;
}

export type AnnotationShape = BoxShape | ArrowShape | TextShape;

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const DEFAULT_COLOR = '#ff3b30';

function shapeToSvg(shape: AnnotationShape, index: number): string {
  switch (shape.type) {
    case 'box': {
      const color = shape.color ?? DEFAULT_COLOR;
      const sw = shape.strokeWidth ?? 3;
      const fill = shape.fill ?? 'none';
      return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" fill="${fill}" stroke="${color}" stroke-width="${sw}"/>`;
    }
    case 'arrow': {
      const color = shape.color ?? DEFAULT_COLOR;
      const sw = shape.strokeWidth ?? 3;
      return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" stroke="${color}" stroke-width="${sw}" marker-end="url(#arrowhead${index})"/>`;
    }
    case 'text': {
      const color = shape.color ?? DEFAULT_COLOR;
      const fs = shape.fontSize ?? 24;
      return `<text x="${shape.x}" y="${shape.y}" fill="${color}" font-family="sans-serif" font-size="${fs}" font-weight="bold">${escapeXml(shape.text)}</text>`;
    }
    default:
      return '';
  }
}

export function buildAnnotationSvg(
  width: number,
  height: number,
  shapes: readonly AnnotationShape[],
): string {
  // Per-arrow markers so each arrowhead matches its line colour (librsvg does
  // not support `context-stroke`).
  const markers = shapes
    .map((s, i) =>
      s.type === 'arrow'
        ? `<marker id="arrowhead${i}" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 Z" fill="${s.color ?? DEFAULT_COLOR}"/></marker>`
        : '',
    )
    .join('');
  const defs = markers ? `<defs>${markers}</defs>` : '';
  const body = shapes.map((s, i) => shapeToSvg(s, i)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${defs}${body}</svg>`;
}
