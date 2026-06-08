import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export interface ImageAnalysisInput {
  readonly url: string;
  readonly prompt?: string;
}

export class ImageAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async analyze(input: ImageAnalysisInput): Promise<string> {
    const stream = this.aiRouter.complete(
      { policy: 'vision', requireCapabilities: ['vision'] },
      {
        messages: [
          { role: 'system', content: PROMPTS.image },
          {
            role: 'user',
            content: [
              { type: 'text', text: input.prompt ?? 'Describe this image in detail.' },
              { type: 'image_url', url: input.url, detail: 'high' },
            ],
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
