import type { AIRouter } from '@horizon/ai-router';
import { collectCompletion } from '@horizon/agents';
import type { ChatLLMMessage, ChatLLMPort } from '@horizon/application';

/**
 * Bridges the application-layer `ChatLLMPort` (used by SendMessageUseCase
 * for direct chat-mode replies) onto the multi-provider `AIRouter`.
 */
export class AIRouterChatLLMAdapter implements ChatLLMPort {
  constructor(private readonly aiRouter: AIRouter) {}

  async complete(input: {
    messages: ReadonlyArray<ChatLLMMessage>;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{ text: string }> {
    const stream = this.aiRouter.complete(
      { policy: 'cheap' },
      {
        messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
        maxTokens: input.maxTokens ?? 600,
        temperature: input.temperature ?? 0.7,
      },
    );
    const r = await collectCompletion(stream);
    return { text: r.text };
  }
}
