import { UpstreamError } from '@horizon/shared-utils';
import { Ollama } from 'ollama';
import type {
  Capability,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelInfo,
  ModelProvider,
} from '../types.js';

export interface OllamaProviderConfig {
  readonly host?: string;
  readonly defaultModel?: string;
  readonly embeddingModel?: string;
}

export class OllamaProvider implements ModelProvider {
  readonly id = 'ollama' as const;
  readonly capabilities: readonly Capability[] = [
    'reasoning',
    'coding',
    'summarization',
    'embedding',
  ];
  readonly availableModels: readonly ModelInfo[] = [
    { id: 'llama3.2', contextWindow: 131_072 },
    { id: 'qwen2.5-coder', contextWindow: 32_768 },
    { id: 'mxbai-embed-large', contextWindow: 512 },
  ];
  readonly isConfigured: boolean;
  private readonly client: Ollama | null;
  private readonly defaultModel: string;
  private readonly embeddingModel: string;

  constructor(cfg: OllamaProviderConfig) {
    this.isConfigured = !!cfg.host;
    this.client = cfg.host ? new Ollama({ host: cfg.host }) : null;
    this.defaultModel = cfg.defaultModel ?? 'llama3.2';
    this.embeddingModel = cfg.embeddingModel ?? 'mxbai-embed-large';
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    if (!this.client) throw new UpstreamError('ollama', 'not configured');
    const stream = await this.client.chat({
      model: req.model ?? this.defaultModel,
      stream: true,
      messages: req.messages.map((m) => ({
        role: m.role,
        content:
          typeof m.content === 'string'
            ? m.content
            : m.content.map((p) => (p.type === 'text' ? p.text : '')).join(''),
      })),
      options: {
        ...(req.temperature !== undefined && { temperature: req.temperature }),
        ...(req.maxTokens !== undefined && { num_predict: req.maxTokens }),
      },
    });
    let totalTokens = 0;
    for await (const part of stream) {
      if (part.message?.content) {
        yield { type: 'text', delta: part.message.content };
      }
      if (part.done) {
        totalTokens = (part.prompt_eval_count ?? 0) + (part.eval_count ?? 0);
      }
    }
    yield {
      type: 'done',
      finishReason: 'stop',
      usage: { promptTokens: 0, completionTokens: 0, totalTokens },
    };
  }

  async embed(req: EmbeddingRequest): Promise<number[][]> {
    if (!this.client) throw new UpstreamError('ollama', 'not configured');
    const out: number[][] = [];
    for (const input of req.input) {
      const res = await this.client.embeddings({
        model: req.model ?? this.embeddingModel,
        prompt: input,
      });
      out.push(res.embedding);
    }
    return out;
  }
}
