import type { CompletionChunk } from '@horizon/ai-router';

export interface CompletionResult {
  readonly text: string;
  readonly toolCalls: ReadonlyArray<{ id: string; name: string; args: string }>;
  readonly finishReason: 'stop' | 'length' | 'tool_calls' | 'content_filter' | 'error';
  readonly usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
}

export async function collectCompletion(
  stream: AsyncIterable<CompletionChunk>,
): Promise<CompletionResult> {
  let text = '';
  const toolCalls: Array<{ id: string; name: string; args: string }> = [];
  let finishReason: CompletionResult['finishReason'] = 'stop';
  let usage: CompletionResult['usage'];
  for await (const chunk of stream) {
    if (chunk.type === 'text') text += chunk.delta;
    else if (chunk.type === 'tool_call') toolCalls.push({ id: chunk.id, name: chunk.name, args: chunk.args });
    else if (chunk.type === 'done') {
      finishReason = chunk.finishReason;
      usage = chunk.usage;
    }
  }
  return { text, toolCalls, finishReason, ...(usage && { usage }) };
}

export function tryParseJson<T = unknown>(s: string): T | null {
  try {
    return JSON.parse(s) as T;
  } catch {
    const m = /```(?:json)?\s*([\s\S]*?)\s*```/.exec(s);
    if (m?.[1]) {
      try {
        return JSON.parse(m[1]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
