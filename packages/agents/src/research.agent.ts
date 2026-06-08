import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export interface ResearchInput {
  readonly query: string;
  readonly sources?: ReadonlyArray<{ url: string; title?: string; snippet?: string }>;
}

export interface ResearchOutput {
  readonly summary: string;
  readonly citations: ReadonlyArray<{ url: string; quote?: string }>;
}

export class ResearchAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async investigate(input: ResearchInput): Promise<ResearchOutput> {
    const sourceBlock = input.sources?.length
      ? `\n\nSources:\n${input.sources.map((s, i) => `[${i + 1}] ${s.url}\n${s.snippet ?? ''}`).join('\n\n')}`
      : '';
    const stream = this.aiRouter.complete(
      { policy: 'summarization' },
      {
        messages: [
          { role: 'system', content: PROMPTS.research },
          { role: 'user', content: `${input.query}${sourceBlock}` },
        ],
        temperature: 0.2,
        maxTokens: 2000,
      },
    );
    const r = await collectCompletion(stream);
    return {
      summary: r.text,
      citations: input.sources?.map((s) => ({ url: s.url })) ?? [],
    };
  }
}
