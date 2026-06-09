import { describe, expect, it } from 'vitest';
import type { ChatLLMMessage } from '../../../ports/chat-llm.port.js';
import {
  CHAT_HISTORY_TOKEN_BUDGET,
  boundChatHistory,
  cappedReplyTokens,
} from '../history-budget.js';

const big = (n: number): string => 'x'.repeat(n);

describe('boundChatHistory', () => {
  it('keeps the system message and latest user turn, dropping oldest turns over budget', () => {
    const messages: ChatLLMMessage[] = [
      { role: 'system', content: 'system instructions' },
      { role: 'user', content: big(8000) },
      { role: 'assistant', content: big(8000) },
      { role: 'user', content: 'the latest question' },
    ];
    const out = boundChatHistory(messages, 100);
    expect(out[0]?.role).toBe('system');
    expect(out.some((m) => m.content === 'the latest question')).toBe(true);
    expect(out.length).toBeLessThan(messages.length);
  });

  it('returns the whole history unchanged when within budget', () => {
    const messages: ChatLLMMessage[] = [
      { role: 'system', content: 's' },
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'hi' },
      { role: 'user', content: 'how are you?' },
    ];
    const out = boundChatHistory(messages, CHAT_HISTORY_TOKEN_BUDGET);
    expect(out).toHaveLength(4);
    expect(out.map((m) => m.content)).toEqual(['s', 'hello', 'hi', 'how are you?']);
  });
});

describe('cappedReplyTokens', () => {
  it('passes a request under the policy ceiling through unchanged', () => {
    expect(cappedReplyTokens(600)).toBe(600);
  });

  it('caps a request above the reasoning ceiling', () => {
    expect(cappedReplyTokens(1_000_000)).toBe(1500);
  });

  it('returns the policy ceiling when no request is supplied', () => {
    expect(cappedReplyTokens()).toBe(1500);
  });
});
