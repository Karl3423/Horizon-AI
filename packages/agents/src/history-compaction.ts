import type { AIRouter, ChatMessage } from '@horizon/ai-router';
import { type TokenCounter, countMessagesTokens } from '@horizon/ai-router';
import { collectCompletion } from './stream-utils.js';

/**
 * Minimal surface of {@link AIRouter} that history compaction needs. Declared
 * separately so tests can supply a lightweight mock without constructing a
 * full router.
 */
export type CompletionRunner = Pick<AIRouter, 'complete'>;

export interface CompactionOptions {
  /** How many of the most recent non-system turns to keep verbatim. */
  readonly keepRecentTurns?: number;
  /** Only compact when the history exceeds this token budget. */
  readonly triggerTokenBudget?: number;
  /** Cap on the summary completion length. */
  readonly summaryMaxTokens?: number;
  readonly counter?: TokenCounter;
}

const DEFAULTS = {
  keepRecentTurns: 4,
  triggerTokenBudget: 2_000,
  summaryMaxTokens: 400,
} as const;

export interface CompactionPlan {
  /** All system messages, in original order (always preserved). */
  readonly system: ChatMessage[];
  /** Oldest non-system turns destined to be summarized. */
  readonly toSummarize: ChatMessage[];
  /** Recent non-system turns kept verbatim. */
  readonly toKeep: ChatMessage[];
  /** Whether compaction is worthwhile (over budget AND something to summarize). */
  readonly shouldCompact: boolean;
}

/**
 * Pure planning step: split a history into system messages, an older slice to
 * summarize, and a recent slice to keep verbatim — and decide whether
 * compacting is worth it. No LLM calls, fully deterministic, easy to test.
 */
export function planCompaction(
  messages: readonly ChatMessage[],
  options: CompactionOptions = {},
): CompactionPlan {
  const keepRecentTurns = options.keepRecentTurns ?? DEFAULTS.keepRecentTurns;
  const triggerTokenBudget = options.triggerTokenBudget ?? DEFAULTS.triggerTokenBudget;
  const counter = options.counter;

  const system = messages.filter((m) => m.role === 'system');
  const nonSystem = messages.filter((m) => m.role !== 'system');

  const keepCount = Math.min(keepRecentTurns, nonSystem.length);
  const splitAt = nonSystem.length - keepCount;
  const toSummarize = nonSystem.slice(0, splitAt);
  const toKeep = nonSystem.slice(splitAt);

  const totalTokens = countMessagesTokens(messages, counter);
  const shouldCompact = toSummarize.length > 0 && totalTokens > triggerTokenBudget;

  return { system, toSummarize, toKeep, shouldCompact };
}

/** Wrap a summary string as a system note that stands in for the older turns. */
export function buildSummaryNote(summary: string): ChatMessage {
  return {
    role: 'system',
    content: `Summary of earlier conversation (older turns condensed to save context):\n${summary}`,
  };
}

/**
 * Pure assembly step: system messages + the summary note + the kept recent
 * turns. Deterministic and independently testable.
 */
export function applyCompaction(plan: CompactionPlan, summary: string): ChatMessage[] {
  return [...plan.system, buildSummaryNote(summary), ...plan.toKeep];
}

/** Render the to-summarize slice into a compact transcript for the summarizer. */
function renderTranscript(messages: readonly ChatMessage[]): string {
  return messages
    .map((m) => {
      const text =
        typeof m.content === 'string'
          ? m.content
          : m.content.map((p) => (p.type === 'text' ? p.text : p.url)).join(' ');
      return `${m.role.toUpperCase()}: ${text}`;
    })
    .join('\n');
}

/**
 * Summarize older turns using the cheap policy. Isolated so callers/tests can
 * stub the LLM independently of the assembly logic.
 */
export async function summarizeMessages(
  aiRouter: CompletionRunner,
  messages: readonly ChatMessage[],
  summaryMaxTokens: number = DEFAULTS.summaryMaxTokens,
): Promise<string> {
  if (messages.length === 0) return '';
  const stream = aiRouter.complete(
    { policy: 'cheap' },
    {
      messages: [
        {
          role: 'system',
          content:
            'Condense the following conversation excerpt into a terse factual summary. Preserve user goals, decisions, file names and any constraints. Omit pleasantries. Output plain prose, no preamble.',
        },
        { role: 'user', content: renderTranscript(messages) },
      ],
      temperature: 0,
      maxTokens: summaryMaxTokens,
    },
  );
  const r = await collectCompletion(stream);
  return r.text.trim();
}

/**
 * Compact a long message history: summarize the oldest turns into a single
 * note and keep recent turns verbatim. Returns the history unchanged when
 * compaction is not worthwhile, so it is safe to call unconditionally inside
 * chat/task flows without changing their public signatures.
 */
export async function compactHistory(
  aiRouter: CompletionRunner,
  messages: readonly ChatMessage[],
  options: CompactionOptions = {},
): Promise<ChatMessage[]> {
  const plan = planCompaction(messages, options);
  if (!plan.shouldCompact) return [...messages];
  const summary = await summarizeMessages(
    aiRouter,
    plan.toSummarize,
    options.summaryMaxTokens ?? DEFAULTS.summaryMaxTokens,
  );
  if (!summary) return [...messages];
  return applyCompaction(plan, summary);
}
