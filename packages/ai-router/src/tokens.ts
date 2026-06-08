/**
 * Lightweight, approximate token counter. Good enough for budgeting and
 * routing decisions; not a replacement for tiktoken in production.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  // Rough heuristic: ~4 chars per token for English / German.
  return Math.ceil(text.length / 4);
}

export function estimateCostUsd(input: {
  inputTokens: number;
  outputTokens: number;
  inputCostPerMTok?: number;
  outputCostPerMTok?: number;
}): number {
  const inCost = ((input.inputCostPerMTok ?? 0) * input.inputTokens) / 1_000_000;
  const outCost = ((input.outputCostPerMTok ?? 0) * input.outputTokens) / 1_000_000;
  return Number((inCost + outCost).toFixed(6));
}
