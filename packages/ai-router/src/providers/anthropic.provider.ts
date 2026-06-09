import Anthropic from '@anthropic-ai/sdk';
import { UpstreamError } from '@horizon/shared-utils';
import type {
  Capability,
  ChatMessage,
  CompletionChunk,
  CompletionRequest,
  ModelInfo,
  ModelProvider,
} from '../types.js';

export interface AnthropicProviderConfig {
  readonly apiKey?: string;
  readonly defaultModel?: string;
}

export class AnthropicProvider implements ModelProvider {
  readonly id = 'anthropic' as const;
  readonly capabilities: readonly Capability[] = [
    'reasoning',
    'coding',
    'summarization',
    'vision',
    'function-calling',
  ];
  readonly availableModels: readonly ModelInfo[] = [
    {
      id: 'claude-3-5-sonnet-latest',
      contextWindow: 200_000,
      inputCostPerMTok: 3,
      outputCostPerMTok: 15,
    },
    {
      id: 'claude-3-5-haiku-latest',
      contextWindow: 200_000,
      inputCostPerMTok: 0.8,
      outputCostPerMTok: 4,
    },
  ];
  readonly isConfigured: boolean;
  private readonly client: Anthropic | null;
  private readonly defaultModel: string;

  constructor(cfg: AnthropicProviderConfig) {
    this.isConfigured = !!cfg.apiKey;
    this.client = cfg.apiKey ? new Anthropic({ apiKey: cfg.apiKey }) : null;
    this.defaultModel = cfg.defaultModel ?? 'claude-3-5-sonnet-latest';
  }

  async *complete(req: CompletionRequest): AsyncIterable<CompletionChunk> {
    if (!this.client) throw new UpstreamError('anthropic', 'not configured');

    const systemMsg = req.messages.find((m) => m.role === 'system');
    const otherMessages = req.messages.filter((m) => m.role !== 'system');

    const stream = await this.client.messages.stream({
      model: req.model ?? this.defaultModel,
      max_tokens: req.maxTokens ?? 4096,
      ...(systemMsg && {
        system: typeof systemMsg.content === 'string' ? systemMsg.content : '',
      }),
      messages: otherMessages.map(toAnthropicMessage),
      ...(req.tools && {
        tools: req.tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.parameters as Anthropic.Tool.InputSchema,
        })),
      }),
      ...(req.temperature !== undefined && { temperature: req.temperature }),
      ...(req.stopSequences && { stop_sequences: req.stopSequences as string[] }),
    });

    let inputTokens = 0;
    let outputTokens = 0;
    const toolBufs = new Map<string, { name: string; args: string }>();

    for await (const event of stream) {
      if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
        toolBufs.set(event.content_block.id, {
          name: event.content_block.name,
          args: '',
        });
      }
      if (event.type === 'content_block_delta') {
        if (event.delta.type === 'text_delta') {
          yield { type: 'text', delta: event.delta.text };
        } else if (event.delta.type === 'input_json_delta') {
          const last = Array.from(toolBufs.entries()).at(-1);
          if (last) last[1].args += event.delta.partial_json;
        }
      }
      if (event.type === 'message_delta' && event.usage) {
        outputTokens = event.usage.output_tokens ?? outputTokens;
      }
      if (event.type === 'message_start' && event.message.usage) {
        inputTokens = event.message.usage.input_tokens ?? inputTokens;
      }
    }
    for (const [id, tc] of toolBufs) {
      yield { type: 'tool_call', id, name: tc.name, args: tc.args };
    }
    yield {
      type: 'done',
      finishReason: 'stop',
      usage: {
        promptTokens: inputTokens,
        completionTokens: outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
    };
  }
}

function toAnthropicMessage(m: ChatMessage): Anthropic.MessageParam {
  const role = m.role === 'assistant' ? 'assistant' : 'user';
  if (typeof m.content === 'string') return { role, content: m.content };
  return {
    role,
    content: m.content.map((p) =>
      p.type === 'text'
        ? { type: 'text' as const, text: p.text }
        : {
            type: 'image' as const,
            source: { type: 'url', url: p.url },
          },
    ) as Anthropic.MessageParam['content'],
  };
}
