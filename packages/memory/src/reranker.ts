export interface Rerankable {
  readonly text: string;
  readonly score: number;
}

/**
 * Lightweight lexical reranker — boosts the cosine score with simple
 * BM25-ish overlap signals. Good enough to clean up obvious noise from
 * pure vector search; can be swapped for a cross-encoder later.
 */
export function rerank<T extends Rerankable>(query: string, items: readonly T[]): T[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [...items];
  return [...items]
    .map((it) => {
      const tTokens = tokenize(it.text);
      const overlap = countOverlap(qTokens, tTokens);
      const boost = overlap / Math.max(qTokens.length, 1);
      return { ...it, score: it.score * 0.7 + boost * 0.3 };
    })
    .sort((a, b) => b.score - a.score);
}

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
}

function countOverlap(a: string[], b: string[]): number {
  const setB = new Set(b);
  let count = 0;
  for (const t of a) if (setB.has(t)) count++;
  return count;
}
