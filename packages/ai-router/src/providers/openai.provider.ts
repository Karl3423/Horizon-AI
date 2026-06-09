import { UpstreamError } from '@horizon/shared-utils';
import OpenAI from 'openai';
import type {
  Capability,
  ChatMessage,
  CompletionChunk,
  CompletionRequest,
  EmbeddingRequest,
  ModelInfo,
  ModelProvider,
} from '../types.js';

export interface OpenAIProviderConfig {
  readonly apiKey?: string;
  readonly defaultModel?: string;
  readonly embeddingModel?: string;
  readonly baseURL?: string;
}

export class OpenAIProvider implements ModelProvider {
  readonly id = 'openai' as const;
  readonly capabilities: readonly Capability[] = [
    'reasoning',
    'coding',
    'summarization',
    'vision',
    'embedding',
    'function-calling',
    'json-mode',
  ];
  readonly availableModels: readonly ModelInfo[] = [
    { id: 'gpt-4o', contextWindow: 128_000, inputCostPerMTok: 2.5, outputCostPerMTok: 10 },
    { id: 'gpt-4o-mini', contextWindow: 128_000, inputCostPerMTok: 0.15, outputCostPerMTok: 0.6 },
  ];
  readonly isConfigured: boolean;
  private readonly client: OpenAI | null;
  private readonly defaultModel: string;
  private readonly embeddingModel: string;

  constructor(cfg: OpenAIProviderConfig) {
    this.isConfigured = !!cfg.apiKey;
    this.client = cfg.apiKey
      ? new OpenAI({ apiKey: cfg.apiKey, ...(cfg.baseURL && { baseURL: cfg.baseURL }) })
      : null;
    this.defaultModel = cfg.defaultModel ?? 'gpt-4o-mini';
    this.embeddingModel = cfg.embeddingModel ?? 'text-embedding-3-large';
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    if (!this.client) throw new UpstreamError('openai', 'not configured');
    const stream = await this.client.chat.completions.create({
      model: req.model ?? this.defaultModel,
      stream: true,
      stream_options: { include_usage: true },
      messages: req.messages.map(toOpenAIMessage),
      ...(req.tools && {
        tools: req.tools.map((t) => ({
          type: 'function' as const,
          function: { name: t.name, description: t.description, parameters: t.parameters as never },
        })),
      }),
      ...(req.toolChoice && {
        tool_choice:
          req.toolChoice === 'auto'
            ? 'auto'
            : req.toolChoice === 'none'
              ? 'none'
              : { type: 'function' as const, function: { name: req.toolChoice.name } },
      }),
      ...(req.temperature !== undefined && { temperature: req.temperature }),
      ...(req.maxTokens !== undefined && { max_tokens: req.maxTokens }),
      ...(req.jsonMode && { response_format: { type: 'json_object' as const } }),
      ...(req.stopSequences && { stop: req.stopSequences as string[] }),
    });

    const toolBufs = new Map<number, { id: string; name: string; args: string }>();
    let finishReason: CompletionChunk extends { type: 'done' } ? never : 'stop' = 'stop' as never;
    let usage: { promptTokens: number; completionTokens: number; totalTokens: number } | undefined;

    for await (const part of stream) {
      const choice = part.choices?.[0];
      if (choice?.delta?.content) {
        yield { type: 'text', delta: choice.delta.content };
      }
      if (choice?.delta?.tool_calls) {
        for (const tc of choice.delta.tool_calls) {
          const idx = tc.index ?? 0;
          const cur = toolBufs.get(idx) ?? { id: '', name: '', args: '' };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name = tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          toolBufs.set(idx, cur);
        }
      }
      if (choice?.finish_reason) finishReason = choice.finish_reason as never;
      if (part.usage) {
        usage = {
          promptTokens: part.usage.prompt_tokens,
          completionTokens: part.usage.completion_tokens,
          totalTokens: part.usage.total_tokens,
        };
      }
    }
    for (const tc of toolBufs.values()) {
      yield { type: 'tool_call', id: tc.id, name: tc.name, args: tc.args };
    }
    yield { type: 'done', finishReason: finishReason as 'stop', ...(usage && { usage }) };
  }

  async embed(req: EmbeddingRequest): Promise<number[][]> {
    if (!this.client) throw new UpstreamError('openai', 'not configured');
    const res = await this.client.embeddings.create({
      model: req.model ?? this.embeddingModel,
      input: req.input as string[],
      ...(req.dimensions && { dimensions: req.dimensions }),
    });
    return res.data.map((d) => d.embedding);
  }
}

function toOpenAIMessage(m: ChatMessage): OpenAI.Chat.ChatCompletionMessageParam {
  if (typeof m.content === 'string') {
    return {
      role: m.role as 'system' | 'user' | 'assistant',
      content: m.content,
    } as OpenAI.Chat.ChatCompletionMessageParam;
  }
  return {
    role: m.role as 'user',
    content: m.content.map((p) =>
      p.type === 'text'
        ? { type: 'text' as const, text: p.text }
        : {
            type: 'image_url' as const,
            image_url: { url: p.url, ...(p.detail && { detail: p.detail }) },
          },
    ),
  } as OpenAI.Chat.ChatCompletionMessageParam;
}
