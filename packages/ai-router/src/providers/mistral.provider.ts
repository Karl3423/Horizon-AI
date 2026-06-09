import { UpstreamError } from '@horizon/shared-utils';
import { Mistral } from '@mistralai/mistralai';
import type {
  Capability,
  ChatMessage,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelInfo,
  ModelProvider,
} from '../types.js';

export interface MistralProviderConfig {
  readonly apiKey?: string;
  readonly defaultModel?: string;
  readonly embeddingModel?: string;
}

export class MistralProvider implements ModelProvider {
  readonly id = 'mistral' as const;
  readonly capabilities: readonly Capability[] = [
    'reasoning',
    'coding',
    'summarization',
    'embedding',
    'function-calling',
    'json-mode',
  ];
  readonly availableModels: readonly ModelInfo[] = [
    {
      id: 'mistral-large-latest',
      contextWindow: 128_000,
      inputCostPerMTok: 2,
      outputCostPerMTok: 6,
    },
    {
      id: 'mistral-small-latest',
      contextWindow: 32_000,
      inputCostPerMTok: 0.2,
      outputCostPerMTok: 0.6,
    },
  ];
  readonly isConfigured: boolean;
  private readonly client: Mistral | null;
  private readonly defaultModel: string;
  private readonly embeddingModel: string;

  constructor(cfg: MistralProviderConfig) {
    this.isConfigured = !!cfg.apiKey;
    this.client = cfg.apiKey ? new Mistral({ apiKey: cfg.apiKey }) : null;
    this.defaultModel = cfg.defaultModel ?? 'mistral-small-latest';
    this.embeddingModel = cfg.embeddingModel ?? 'mistral-embed';
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    if (!this.client) throw new UpstreamError('mistral', 'not configured');
    const stream = await this.client.chat.stream({
      model: req.model ?? this.defaultModel,
      messages: req.messages.map(toMistralMessage),
      ...(req.temperature !== undefined && { temperature: req.temperature }),
      ...(req.maxTokens !== undefined && { maxTokens: req.maxTokens }),
      ...(req.jsonMode && { responseFormat: { type: 'json_object' } }),
    });

    let usage: { promptTokens: number; completionTokens: number; totalTokens: number } | undefined;

    for await (const chunk of stream) {
      const delta = chunk.data.choices?.[0]?.delta;
      if (delta?.content && typeof delta.content === 'string') {
        yield { type: 'text', delta: delta.content };
      }
      if (chunk.data.usage) {
        usage = {
          promptTokens: chunk.data.usage.promptTokens ?? 0,
          completionTokens: chunk.data.usage.completionTokens ?? 0,
          totalTokens: chunk.data.usage.totalTokens ?? 0,
        };
      }
    }
    yield { type: 'done', finishReason: 'stop', ...(usage && { usage }) };
  }

  async embed(req: EmbeddingRequest): Promise<number[][]> {
    if (!this.client) throw new UpstreamError('mistral', 'not configured');
    const res = await this.client.embeddings.create({
      model: req.model ?? this.embeddingModel,
      inputs: req.input as string[],
    });
    return res.data.map((d) => d.embedding ?? []);
  }
}

function toMistralMessage(m: ChatMessage) {
  return {
    role: m.role,
    content:
      typeof m.content === 'string'
        ? m.content
        : m.content.map((p) => (p.type === 'text' ? p.text : '')).join(''),
  };
}
