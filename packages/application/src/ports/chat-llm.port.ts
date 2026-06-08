/**
 * Application-layer abstraction over an LLM completion for plain "chat mode"
 * replies (no tools, no workflow). The API layer wires this to an `AIRouter`
 * adapter; the use-case stays free of provider details.
 */
export interface ChatLLMMessage {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface ChatLLMPort {
  /** Generate a single non-streaming reply. */
  complete(input: {
    messages: ReadonlyArray<ChatLLMMessage>;
    maxTokens?: number;
    temperature?: number;
  }): Promise<{ text: string }>;
}
