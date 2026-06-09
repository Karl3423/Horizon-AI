export type Capability =
  | 'reasoning'
  | 'coding'
  | 'summarization'
  | 'vision'
  | 'audio'
  | 'embedding'
  | 'function-calling'
  | 'json-mode';

export interface ChatMessage {
  readonly role: 'system' | 'user' | 'assistant' | 'tool';
  readonly content: string | ChatPart[];
  readonly name?: string;
  readonly toolCallId?: string;
}

export type ChatPart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image_url'; readonly url: string; readonly detail?: 'low' | 'high' | 'auto' };

export interface ToolSchema {
  readonly name: string;
  readonly description: string;
  readonly parameters: unknown;
}

export interface CompletionRequest {
  readonly messages: readonly ChatMessage[];
  readonly model?: string;
  readonly tools?: readonly ToolSchema[];
  readonly toolChoice?: 'auto' | 'none' | { name: string };
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly jsonMode?: boolean;
  readonly stopSequences?: readonly string[];
  readonly signal?: AbortSignal;
}

export type CompletionChunk =
  | { readonly type: 'text'; readonly delta: string }
  | {
      readonly type: 'tool_call';
      readonly id: string;
      readonly name: string;
      readonly args: string;
    }
  | {
      readonly type: 'done';
      readonly finishReason: 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'error';
      readonly usage?: TokenUsage;
    };

export interface TokenUsage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
  readonly costUsd?: number;
}

export interface EmbeddingRequest {
  readonly input: readonly string[];
  readonly model?: string;
  readonly dimensions?: number;
  readonly signal?: AbortSignal;
}

export interface ModelInfo {
  readonly id: string;
  readonly contextWindow: number;
  readonly inputCostPerMTok?: number;
  readonly outputCostPerMTok?: number;
}

export interface ModelProvider {
  readonly id: 'openai' | 'anthropic' | 'mistral' | 'ollama' | 'mock';
  readonly capabilities: readonly Capability[];
  readonly availableModels: readonly ModelInfo[];
  readonly isConfigured: boolean;
  complete(req: CompletionRequest): AsyncIterable<CompletionChunk>;
  embed?(req: EmbeddingRequest): Promise<number[][]>;
}
