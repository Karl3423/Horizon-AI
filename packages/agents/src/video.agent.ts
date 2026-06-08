import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export class VideoAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async describeFrames(frameDescriptions: ReadonlyArray<{ tSec: number; description: string }>): Promise<string> {
    const stream = this.aiRouter.complete(
      { policy: 'summarization' },
      {
        messages: [
          { role: 'system', content: PROMPTS.video },
          {
            role: 'user',
            content:
              `Build a coherent narrative from these per-frame descriptions:\n\n${frameDescriptions
                .map((f) => `[${f.tSec.toFixed(1)}s] ${f.description}`)
                .join('\n')}`,
          },
        ],
        maxTokens: 1500,
        temperature: 0.3,
      },
    );
    const r = await collectCompletion(stream);
    return r.text;
  }
}
