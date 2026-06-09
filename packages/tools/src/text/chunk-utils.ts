/**
 * Pure text-chunking helpers for `text.chunk` (RAG ingestion). All strategies
 * return chunks carrying their character offsets in the original text so callers
 * can map a chunk back to its source span. The token strategy takes an injected
 * tokenizer so the core logic stays dependency-free and unit-testable.
 */

export interface Chunk {
  readonly index: number;
  readonly text: string;
  /** Inclusive start character offset in the original text. */
  readonly start: number;
  /** Exclusive end character offset in the original text. */
  readonly end: number;
}

export interface Tokenizer {
  encode(input: string): number[];
  decode(tokens: number[]): string;
}

function assertWindow(chunkSize: number, overlap: number): void {
  if (chunkSize <= 0) throw new Error('chunkSize must be > 0');
  if (overlap < 0) throw new Error('overlap must be >= 0');
  if (overlap >= chunkSize) throw new Error('overlap must be smaller than chunkSize');
}

/** Fixed-width sliding window over characters. */
export function chunkByChar(text: string, chunkSize: number, overlap: number): Chunk[] {
  assertWindow(chunkSize, overlap);
  const chunks: Chunk[] = [];
  if (text.length === 0) return chunks;
  const step = chunkSize - overlap;
  let i = 0;
  let index = 0;
  while (i < text.length) {
    const end = Math.min(i + chunkSize, text.length);
    chunks.push({ index: index++, text: text.slice(i, end), start: i, end });
    if (end >= text.length) break;
    i += step;
  }
  return chunks;
}

/** Sliding window over tokens; offsets are recovered via incremental decode. */
export function chunkByToken(
  text: string,
  chunkSize: number,
  overlap: number,
  tokenizer: Tokenizer,
): Chunk[] {
  assertWindow(chunkSize, overlap);
  const chunks: Chunk[] = [];
  if (text.length === 0) return chunks;
  const tokens = tokenizer.encode(text);
  if (tokens.length === 0) return chunks;

  // offsets[k] = character length of decode(tokens[0..k]).
  const offsets: number[] = new Array(tokens.length + 1);
  offsets[0] = 0;
  for (let k = 1; k <= tokens.length; k++) {
    offsets[k] = tokenizer.decode(tokens.slice(0, k)).length;
  }

  const step = chunkSize - overlap;
  let i = 0;
  let index = 0;
  while (i < tokens.length) {
    const end = Math.min(i + chunkSize, tokens.length);
    const start = offsets[i]!;
    const charEnd = offsets[end]!;
    chunks.push({ index: index++, text: text.slice(start, charEnd), start, end: charEnd });
    if (end >= tokens.length) break;
    i += step;
  }
  return chunks;
}

export interface Segment {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Split markdown into block-level segments (blank-line separated), keeping offsets. */
export function splitMarkdownSegments(text: string): Segment[] {
  const segments: Segment[] = [];
  const re = /\n[ \t]*\n/g;
  let last = 0;
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const end = m.index;
    if (end > last) {
      const slice = text.slice(last, end);
      if (slice.trim().length > 0) segments.push({ text: slice, start: last, end });
    }
    last = re.lastIndex;
  }
  if (last < text.length) {
    const slice = text.slice(last);
    if (slice.trim().length > 0) segments.push({ text: slice, start: last, end: text.length });
  }
  return segments;
}

/**
 * Pack markdown block segments into chunks no larger than `chunkSize` chars,
 * re-including trailing segments to honour `overlap`. Segments larger than
 * `chunkSize` are themselves char-split so no chunk exceeds the budget.
 */
export function chunkByMarkdown(text: string, chunkSize: number, overlap: number): Chunk[] {
  assertWindow(chunkSize, overlap);
  if (text.trim().length === 0) return [];
  const segments = splitMarkdownSegments(text);
  if (segments.length === 0) return [];

  const chunks: Chunk[] = [];
  let index = 0;
  let i = 0;
  while (i < segments.length) {
    const first = segments[i]!;
    // Oversized single segment → fall back to char chunking for that span.
    if (first.end - first.start > chunkSize) {
      for (const c of chunkByChar(first.text, chunkSize, overlap)) {
        chunks.push({
          index: index++,
          text: c.text,
          start: first.start + c.start,
          end: first.start + c.end,
        });
      }
      i += 1;
      continue;
    }

    let j = i;
    let end = first.end;
    while (j + 1 < segments.length) {
      const next = segments[j + 1]!;
      if (next.end - first.start > chunkSize) break;
      j += 1;
      end = next.end;
    }
    const start = first.start;
    chunks.push({ index: index++, text: text.slice(start, end), start, end });

    if (j + 1 >= segments.length) break;

    // Step back over trailing segments to create the requested overlap.
    let k = j;
    let ov = 0;
    while (k > i && ov < overlap) {
      const seg = segments[k]!;
      ov += seg.end - seg.start;
      k -= 1;
    }
    i = Math.max(k + 1, i + 1);
  }
  return chunks;
}
