import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export interface FileSummaryInput {
  readonly filename: string;
  readonly content: string;
  readonly question?: string;
}

export class FileAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async summarize(input: FileSummaryInput): Promise<string> {
    const stream = this.aiRouter.complete(
      { policy: 'summarization' },
      {
        messages: [
          { role: 'system', content: PROMPTS.file },
          {
            role: 'user',
            content:
              `File: ${input.filename}\n` +
              (input.question ? `Question: ${input.question}\n\n` : '') +
              `Content (truncated):\n${input.content.slice(0, 50_000)}`,
          },
        ],
        temperature: 0.2,
        maxTokens: 1500,
      },
    );
    const r = await collectCompletion(stream);
    return r.text;
  }
}
