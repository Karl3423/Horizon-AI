import { describe, expect, it } from 'vitest';
import {
  RECOMMENDED_MAX_TOKENS,
  capMaxTokens,
  countMessageTokens,
  countMessagesTokens,
  defaultTokenCounter,
  messageToText,
  trimMessagesToBudget,
} from './token-budget.js';
import type { ChatMessage } from './types.js';

const sys: ChatMessage = { role: 'system', content: 'SYSTEM PROMPT' };
const u = (content: string): ChatMessage => ({ role: 'user', content });
const a = (content: string): ChatMessage => ({ role: 'assistant', content });

describe('messageToText', () => {
  it('returns string content unchanged', () => {
    expect(messageToText('hello')).toBe('hello');
  });
  it('joins multi-part content', () => {
    expect(
      messageToText([
        { type: 'text', text: 'a' },
        { type: 'image_url', url: 'http://x/y.png' },
      ]),
    ).toBe('a\nhttp://x/y.png');
  });
});

describe('token counting', () => {
  it('adds per-message overhead', () => {
    const m = u('abcd'); // 4 chars => 1 token + overhead
    expect(countMessageTokens(m)).toBe(defaultTokenCounter('abcd') + 4);
  });
  it('sums all messages', () => {
    const msgs = [sys, u('hello world'), a('hi')];
    const sum = msgs.reduce((acc, m) => acc + countMessageTokens(m), 0);
    expect(countMessagesTokens(msgs)).toBe(sum);
  });
});

describe('trimMessagesToBudget', () => {
  it('returns empty for empty input', () => {
    expect(trimMessagesToBudget([], { maxTokens: 100 })).toEqual([]);
  });

  it('keeps everything when already under budget', () => {
    const msgs = [sys, u('short')];
    expect(trimMessagesToBudget(msgs, { maxTokens: 10_000 })).toEqual(msgs);
  });

  it('always keeps the system prompt and the latest user turn', () => {
    const msgs = [
      sys,
      u('oldest user turn with quite a lot of text to inflate token count'),
      a('an old assistant answer that is also fairly long and droppable here'),
      u('the latest user question'),
    ];
    const trimmed = trimMessagesToBudget(msgs, { maxTokens: 1 });
    expect(trimmed[0]).toEqual(sys);
    expect(trimmed[trimmed.length - 1]).toEqual(u('the latest user question'));
    // The two oldest non-protected turns must have been dropped.
    expect(trimmed).toHaveLength(2);
  });

  it('drops oldest turns first, preserving order of kept turns', () => {
    const big = 'x'.repeat(400); // ~100 tokens each
    const msgs = [sys, a(`first ${big}`), a(`second ${big}`), u('latest')];
    const budget =
      countMessageTokens(sys) +
      countMessageTokens(a(`second ${big}`)) +
      countMessageTokens(u('latest')) +
      5;
    const trimmed = trimMessagesToBudget(msgs, { maxTokens: budget });
    expect(trimmed.map((m) => messageToText(m.content))).toEqual([
      'SYSTEM PROMPT',
      `second ${big}`,
      'latest',
    ]);
  });

  it('respects a pluggable counter', () => {
    const everythingIsHuge: (s: string) => number = () => 1000;
    const msgs = [sys, a('a'), u('b')];
    const trimmed = trimMessagesToBudget(msgs, {
      maxTokens: 2500,
      counter: everythingIsHuge,
    });
    // sys + latest user are protected (2000), the assistant turn is dropped.
    expect(trimmed).toEqual([sys, u('b')]);
  });
});

describe('capMaxTokens', () => {
  it('returns the policy default when nothing requested', () => {
    expect(capMaxTokens('cheap')).toBe(RECOMMENDED_MAX_TOKENS.cheap);
  });
  it('caps an oversized request to the policy ceiling', () => {
    expect(capMaxTokens('cheap', 99_999)).toBe(RECOMMENDED_MAX_TOKENS.cheap);
  });
  it('passes through a request below the ceiling', () => {
    expect(capMaxTokens('reasoning', 500)).toBe(500);
  });
  it('falls back to the ceiling for non-positive requests', () => {
    expect(capMaxTokens('coding', 0)).toBe(RECOMMENDED_MAX_TOKENS.coding);
  });
  it('supports custom caps', () => {
    expect(capMaxTokens('cheap', 9999, { ...RECOMMENDED_MAX_TOKENS, cheap: 64 })).toBe(64);
  });
});
