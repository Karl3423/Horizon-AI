import type { ToolRegistry } from './registry.js';
import type { Tool } from './tool.js';

export interface ToolSelection {
  readonly tool: Tool;
  readonly input: Record<string, unknown>;
  readonly confidence: number;
  readonly rationale: string;
}

export interface ToolSelectorPort {
  /**
   * Given a step description and a registry, pick the best tool.
   * Implementations may use LLM function-calling, embedding similarity,
   * or rule-based matching.
   */
  select(input: {
    stepDescription: string;
    context?: Record<string, unknown>;
    candidates?: readonly string[];
  }): Promise<ToolSelection | null>;
}

/**
 * Simple keyword-matching selector. Used as a fallback when no LLM
 * router is configured (tests, dev, offline mode).
 */
export class KeywordToolSelector implements ToolSelectorPort {
  constructor(private readonly registry: ToolRegistry) {}

  async select(input: {
    stepDescription: string;
    candidates?: readonly string[];
  }): Promise<ToolSelection | null> {
    const desc = input.stepDescription.toLowerCase();
    const tools = input.candidates
      ? (input.candidates
          .map((id) => this.registry.get(id))
          .filter((t): t is Tool => !!t) as Tool[])
      : this.registry.list();

    let best: { tool: Tool; score: number } | null = null;
    for (const t of tools) {
      const hay = `${t.id} ${t.name} ${t.description}`.toLowerCase();
      const score = scoreOverlap(desc, hay);
      if (!best || score > best.score) best = { tool: t, score };
    }
    if (!best || best.score === 0) return null;
    return {
      tool: best.tool,
      input: {},
      confidence: Math.min(1, best.score / 5),
      rationale: 'keyword match',
    };
  }
}

function scoreOverlap(a: string, b: string): number {
  const tokensA = new Set(a.split(/\W+/).filter((t) => t.length > 3));
  const tokensB = new Set(b.split(/\W+/).filter((t) => t.length > 3));
  let count = 0;
  for (const t of tokensA) if (tokensB.has(t)) count++;
  return count;
}
