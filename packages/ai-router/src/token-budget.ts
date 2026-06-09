import type { RoutingPolicy } from './router.js';
import { estimateTokens } from './tokens.js';
import type { ChatMessage, ChatPart } from './types.js';

/**
 * Pluggable token-counting function. The default uses the chars/4 heuristic
 * from {@link estimateTokens}; callers may swap in a tiktoken-backed counter
 * in production without touching the budgeting logic.
 */
export type TokenCounter = (text: string) => number;

export const defaultTokenCounter: TokenCounter = estimateTokens;

/**
 * Per-message bookkeeping overhead (role marker, separators). Kept small and
 * constant; it only needs to be directionally correct for budgeting.
 */
const PER_MESSAGE_OVERHEAD = 4;

export function messageToText(content: string | readonly ChatPart[]): string {
  if (typeof content === 'string') return content;
  return content.map((part) => (part.type === 'text' ? part.text : part.url)).join('\n');
}

export function countMessageTokens(
  message: ChatMessage,
  counter: TokenCounter = defaultTokenCounter,
): number {
  return counter(messageToText(message.content)) + PER_MESSAGE_OVERHEAD;
}

export function countMessagesTokens(
  messages: readonly ChatMessage[],
  counter: TokenCounter = defaultTokenCounter,
): number {
  let total = 0;
  for (const m of messages) total += countMessageTokens(m, counter);
  return total;
}

export interface TrimOptions {
  /** Target token budget the resulting message list must fit within. */
  readonly maxTokens: number;
  readonly counter?: TokenCounter;
}

/**
 * Drop the oldest non-system, non-latest-user turns until the message list
 * fits within `maxTokens`. System messages and the most recent user turn are
 * ALWAYS preserved, so the model never loses its instructions or the request
 * it is currently answering. Original ordering of kept messages is preserved.
 */
export function trimMessagesToBudget(
  messages: readonly ChatMessage[],
  options: TrimOptions,
): ChatMessage[] {
  const counter = options.counter ?? defaultTokenCounter;
  const n = messages.length;
  if (n === 0) return [];

  const protectedIdx = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (messages[i]!.role === 'system') protectedIdx.add(i);
  }
  for (let i = n - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user') {
      protectedIdx.add(i);
      break;
    }
  }

  const removableOldestFirst: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!protectedIdx.has(i)) removableOldestFirst.push(i);
  }

  const dropped = new Set<number>();
  const currentTotal = (): number => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      if (!dropped.has(i)) sum += countMessageTokens(messages[i]!, counter);
    }
    return sum;
  };

  let cursor = 0;
  while (currentTotal() > options.maxTokens && cursor < removableOldestFirst.length) {
    dropped.add(removableOldestFirst[cursor]!);
    cursor++;
  }

  return messages.filter((_, i) => !dropped.has(i));
}

/**
 * Recommended completion-token caps per routing policy. Cheap classification
 * and routing calls only need a few tokens of JSON; reasoning/coding need
 * room for plans and code. Override via the `caps` argument of
 * {@link capMaxTokens} when a specific call legitimately needs more.
 */
export const RECOMMENDED_MAX_TOKENS: Readonly<Record<RoutingPolicy, number>> = {
  cheap: 256,
  summarization: 1024,
  vision: 1024,
  reasoning: 1500,
  coding: 8000,
  embedding: 0,
};

/**
 * Cap a requested `maxTokens` to the policy ceiling. With no request, returns
 * the policy default. Never returns a value above the policy cap, so a stray
 * large request can't blow the budget.
 */
export function capMaxTokens(
  policy: RoutingPolicy,
  requested?: number,
  caps: Readonly<Record<RoutingPolicy, number>> = RECOMMENDED_MAX_TOKENS,
): number {
  const ceiling = caps[policy];
  if (requested === undefined) return ceiling;
  if (requested <= 0) return ceiling;
  return Math.min(requested, ceiling);
}
