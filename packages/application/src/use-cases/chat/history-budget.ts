import {
  type ChatMessage,
  type RoutingPolicy,
  capMaxTokens,
  messageToText,
  trimMessagesToBudget,
} from '@horizon/ai-router';
import type { ChatLLMMessage } from '../../ports/chat-llm.port.js';

/**
 * Token budget for the prompt sent on a plain chat reply. The trimmer always
 * keeps system messages and the latest user turn, dropping the oldest
 * conversational turns first when the history would exceed this budget.
 */
export const CHAT_HISTORY_TOKEN_BUDGET = 3000;

/** Routing policy whose recommended cap bounds the chat completion length. */
export const CHAT_REPLY_POLICY: RoutingPolicy = 'reasoning';

/**
 * Fit a chat prompt within {@link CHAT_HISTORY_TOKEN_BUDGET} before it is sent
 * to the model. Returns plain {@link ChatLLMMessage} objects so the use-case
 * stays free of router internals.
 */
export function boundChatHistory(
  messages: readonly ChatLLMMessage[],
  budget: number = CHAT_HISTORY_TOKEN_BUDGET,
): ChatLLMMessage[] {
  const trimmed = trimMessagesToBudget(messages as readonly ChatMessage[], {
    maxTokens: budget,
  });
  return trimmed.map((m) => ({
    role: m.role as ChatLLMMessage['role'],
    content: messageToText(m.content),
  }));
}

/**
 * Cap a requested completion length to the policy ceiling so a stray large
 * request can never blow the per-call token budget.
 */
export function cappedReplyTokens(
  requested?: number,
  policy: RoutingPolicy = CHAT_REPLY_POLICY,
): number {
  return capMaxTokens(policy, requested);
}
