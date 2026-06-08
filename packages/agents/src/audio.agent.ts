import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export class AudioAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async describeTranscript(transcript: string): Promise<string> {
    const stream = this.aiRouter.complete(
      { policy: 'summarization' },
      {
        messages: [
          { role: 'system', content: PROMPTS.audio },
          {
            role: 'user',
            content:
              `Analyze and summarize this audio transcript. Identify topic, language, sentiment, key segments:\n\n${transcript.slice(0, 30_000)}`,
          },
        ],
        maxTokens: 1500,
        temperature: 0.2,
      },
    );
    const r = await collectCompletion(stream);
    return r.text;
  }
}
