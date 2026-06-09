import { MessageContent, Task } from '@horizon/domain';
import type { MessageDto, TaskDto } from '@horizon/shared-types';
import {
  type AppError,
  type ChatId,
  ForbiddenError,
  NotFoundError,
  type Result,
  type TaskId,
  type UserId,
  err,
  ok,
  toAppError,
} from '@horizon/shared-utils';
import { messageToDto } from '../../mappers/chat.mapper.js';
import { taskToDto } from '../../mappers/task.mapper.js';
import { ChatPolicy } from '../../policies/chat.policy.js';
import type { ChatLLMPort } from '../../ports/chat-llm.port.js';
import type { ChatRepositoryPort, MessageRepositoryPort } from '../../ports/chat.port.js';
import type { EventBusPort } from '../../ports/event-bus.port.js';
import type { ModeRouterPort } from '../../ports/mode-router.port.js';
import type { TaskQueuePort } from '../../ports/task-queue.port.js';
import type { TaskRepositoryPort } from '../../ports/task.port.js';
import type { Actor, UseCase } from '../../use-case.js';
import { boundChatHistory, cappedReplyTokens } from './history-budget.js';

export interface SendMessageInput {
  readonly actor: Actor;
  readonly chatId: ChatId;
  readonly text: string;
  readonly attachments?: readonly string[];
  readonly modelOverride?: string;
  /** Force a specific mode, bypassing the router. */
  readonly modeOverride?: 'chat' | 'task';
}

export interface SendMessageResult {
  readonly message: MessageDto;
  /** Null when the user request was handled as a direct chat reply. */
  readonly task: TaskDto | null;
  /** The assistant reply, populated synchronously for chat mode. */
  readonly reply?: MessageDto;
  readonly mode: 'chat' | 'task';
  readonly modeReason: string;
}

/**
 * Sending a message creates a Task that the agent runtime will pick up.
 * The message is persisted immediately so the UI can render the user
 * turn, while the assistant turn is streamed once the Task starts.
 */
export class SendMessageUseCase implements UseCase<SendMessageInput, SendMessageResult> {
  constructor(
    private readonly chats: ChatRepositoryPort,
    private readonly messages: MessageRepositoryPort,
    private readonly tasks: TaskRepositoryPort,
    private readonly queue: TaskQueuePort,
    private readonly eventBus: EventBusPort,
    private readonly modeRouter: ModeRouterPort,
    private readonly chatLLM: ChatLLMPort,
  ) {}

  async execute(input: SendMessageInput): Promise<Result<SendMessageResult, AppError>> {
    try {
      const chat = await this.chats.findById(input.chatId);
      if (!chat) return err(new NotFoundError('Chat', input.chatId));
      if (!ChatPolicy.canWrite(input.actor, chat)) {
        return err(new ForbiddenError('Cannot write to this chat'));
      }

      // Look at recent history BEFORE we persist the new user turn, so we
      // can detect whether the previous assistant turn produced an image
      // or a code project. This drives:
      //  - image-refinement routing ("make it realistic" → task)
      //  - code-project follow-up routing ("run it", "add a button" → task)
      const priorRecent = await this.messages.listForChat(chat.id, { limit: 6 });
      const priorImageContext = detectPriorImageContext(priorRecent);
      const priorCodeContext = await detectPriorCodeProjectContext(priorRecent, this.tasks);

      const userMsg = chat.addMessage({
        role: 'user',
        content: MessageContent.fromText(input.text),
      });
      await this.messages.save(userMsg, [...(input.attachments ?? [])]);

      // Auto-title: when this is the first user message in a fresh chat
      // (still bearing the default 'New chat' title), name it after the
      // user's prompt so the Sidebar lists meaningful entries instead of
      // a stack of "New chat". The Domain trims to 120 chars and rejects
      // empty titles via DomainError — guard with try/catch so a weird
      // input never blocks the send flow.
      if (chat.title === 'New chat' && priorRecent.length === 0) {
        try {
          chat.rename(deriveAutoTitle(input.text));
        } catch {
          // ignore — keep default title
        }
      }
      await this.chats.save(chat);

      const priorForRouter =
        priorImageContext || priorCodeContext
          ? {
              ...(priorImageContext && {
                previousResponseHadImage: true,
                ...(priorImageContext.priorPrompt && {
                  previousImagePrompt: priorImageContext.priorPrompt,
                }),
              }),
              ...(priorCodeContext && {
                previousResponseCodeProject: {
                  kind: priorCodeContext.priorKind,
                  entrypoint: priorCodeContext.priorEntrypoint,
                  priorTaskId: priorCodeContext.priorTaskId,
                },
              }),
            }
          : undefined;

      const decision = input.modeOverride
        ? { mode: input.modeOverride, reason: 'forced via override', via: 'heuristic' as const }
        : await this.modeRouter.route({
            text: input.text,
            ...(priorForRouter && { prior: priorForRouter }),
          });

      if (decision.mode === 'chat') {
        const recent = await this.messages.listForChat(chat.id, { limit: 12 });
        const history = recent
          .filter((m) => m.props.role !== 'tool')
          .map((m) => ({
            role: (m.props.role === 'system' ? 'system' : m.props.role) as
              | 'system'
              | 'user'
              | 'assistant',
            content: m.props.content.text,
          }));
        // Ensure the current turn is included even if the read replica is lagging.
        if (history[history.length - 1]?.content !== input.text) {
          history.push({ role: 'user', content: input.text });
        }
        const sys = {
          role: 'system' as const,
          content:
            'You are Horizon, a helpful AI assistant. Reply concisely and conversationally. Match the language of the user.',
        };
        const llm = await this.chatLLM.complete({
          messages: boundChatHistory([sys, ...history]),
          temperature: 0.7,
          maxTokens: cappedReplyTokens(600),
        });
        const replyMsg = chat.addMessage({
          role: 'assistant',
          content: MessageContent.fromText(llm.text.trim() || '…'),
        });
        await this.messages.save(replyMsg, []);
        await this.chats.save(chat);
        await this.eventBus.publish([...chat.pullEvents()]);
        return ok({
          message: messageToDto(userMsg),
          task: null,
          reply: messageToDto(replyMsg),
          mode: 'chat',
          modeReason: decision.reason,
        });
      }

      // Forward image-refinement and code-project follow-up context onto
      // the Task so the worker can pre-stage prior artifacts and the
      // planner can produce a refine / run / edit / preview step instead
      // of a fresh-from-scratch generation.
      const taskContextSeed: Record<string, unknown> = {};
      if (priorImageContext) {
        taskContextSeed.imageRefinement = {
          priorImageFileId: priorImageContext.priorImageFileId,
          priorImageMime: priorImageContext.priorImageMime,
          ...(priorImageContext.priorPrompt && {
            priorPrompt: priorImageContext.priorPrompt,
          }),
          ...(priorImageContext.priorTaskId && {
            priorTaskId: priorImageContext.priorTaskId,
          }),
        };
      }
      if (priorCodeContext) {
        taskContextSeed.codeProject = {
          priorTaskId: priorCodeContext.priorTaskId,
          priorKind: priorCodeContext.priorKind,
          priorEntrypoint: priorCodeContext.priorEntrypoint,
          ...(priorCodeContext.priorPreviewExpiresAt && {
            priorPreviewExpiresAt: priorCodeContext.priorPreviewExpiresAt,
          }),
        };
      }
      const taskContext: Record<string, unknown> | null =
        Object.keys(taskContextSeed).length > 0 ? taskContextSeed : null;

      const task = Task.create({
        userId: input.actor.userId as UserId,
        chatId: chat.id,
        goal: input.text,
        mode: 'task',
        ...(input.modelOverride && { modelHint: input.modelOverride }),
        ...(taskContext && { context: taskContext }),
      });
      await this.tasks.save(task);
      await this.eventBus.publish([...chat.pullEvents(), ...task.pullEvents()]);
      await this.queue.enqueueTask({ taskId: task.id });

      return ok({
        message: messageToDto(userMsg),
        task: taskToDto(task),
        mode: 'task',
        modeReason: decision.reason,
      });
    } catch (e) {
      return err(toAppError(e));
    }
  }
}

interface PriorImageContext {
  readonly priorImageFileId: string;
  readonly priorImageMime: string;
  readonly priorPrompt?: string;
  readonly priorTaskId?: string;
}

/**
 * Look at the most recent assistant turn (and its preceding user turn)
 * and decide whether it produced an image. Used to bias the mode router
 * and to seed `task.context.imageRefinement` for the planner.
 *
 * `messages` is expected ascending by createdAt (the canonical shape of
 * `MessageRepositoryPort.listForChat`).
 */
function detectPriorImageContext(
  messages: readonly {
    props: { role: string; content: { parts: readonly unknown[] }; taskId?: string | null };
  }[],
): PriorImageContext | null {
  if (messages.length === 0) return null;

  let lastAssistant: (typeof messages)[number] | null = null;
  let lastAssistantIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.props.role === 'assistant') {
      lastAssistant = messages[i]!;
      lastAssistantIdx = i;
      break;
    }
  }
  if (!lastAssistant) return null;

  const imagePart = lastAssistant.props.content.parts.find(
    (p): p is { type: 'image'; fileId: string; mime: string } =>
      typeof p === 'object' && p != null && (p as { type?: unknown }).type === 'image',
  );
  if (!imagePart) return null;

  let priorPrompt: string | undefined;
  for (let i = lastAssistantIdx - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.props.role === 'user') {
      const text = m.props.content.parts
        .filter(
          (p): p is { type: 'text'; text: string } =>
            typeof p === 'object' && p != null && (p as { type?: unknown }).type === 'text',
        )
        .map((p) => p.text)
        .join('')
        .trim();
      if (text.length > 0) priorPrompt = text;
      break;
    }
  }

  return {
    priorImageFileId: String(imagePart.fileId),
    priorImageMime: String(imagePart.mime),
    ...(priorPrompt && { priorPrompt }),
    ...(lastAssistant.props.taskId && {
      priorTaskId: String(lastAssistant.props.taskId),
    }),
  };
}

interface PriorCodeProjectContext {
  readonly priorTaskId: string;
  readonly priorKind: 'python' | 'node' | 'web' | 'shell';
  readonly priorEntrypoint: string;
  /**
   * ISO timestamp at which the previous task's live preview expires. Lets the
   * worker / planner reason about whether the user's "open it" likely lands
   * on a still-alive preview vs. needs a fresh one. (Authoritative liveness
   * is still re-checked by the preview tool itself.)
   */
  readonly priorPreviewExpiresAt?: string;
}

/**
 * Look at the most recent assistant turn with a `taskId`; load that task
 * and, if `context.codeProject.kind` + `entrypoint` are set, return them
 * so the router and the new task can treat the next user message as a
 * code-project follow-up (run / open / edit).
 */
async function detectPriorCodeProjectContext(
  messages: readonly { props: { role: string; taskId?: string | null } }[],
  tasks: TaskRepositoryPort,
): Promise<PriorCodeProjectContext | null> {
  if (messages.length === 0) return null;

  let priorTaskId: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.props.role === 'assistant' && m.props.taskId) {
      priorTaskId = String(m.props.taskId);
      break;
    }
  }
  if (!priorTaskId) return null;

  try {
    const task = await tasks.findById(priorTaskId as TaskId);
    if (!task) return null;
    const ctx = task.context as { codeProject?: unknown } | null;
    const cp = ctx?.codeProject;
    if (!cp || typeof cp !== 'object') return null;
    const r = cp as Record<string, unknown>;
    const kind = typeof r.kind === 'string' ? r.kind : null;
    const entrypoint = typeof r.entrypoint === 'string' ? r.entrypoint : null;
    if (!kind || !entrypoint) return null;
    if (kind !== 'python' && kind !== 'node' && kind !== 'web' && kind !== 'shell') {
      return null;
    }
    const preview = r.preview as { expiresAt?: unknown } | undefined;
    const priorPreviewExpiresAt =
      preview && typeof preview.expiresAt === 'string' ? preview.expiresAt : undefined;
    return {
      priorTaskId,
      priorKind: kind,
      priorEntrypoint: entrypoint,
      ...(priorPreviewExpiresAt && { priorPreviewExpiresAt }),
    };
  } catch {
    return null;
  }
}

/**
 * Derive a short, human-readable chat title from the first user message.
 * Collapses whitespace, drops trailing punctuation, hard-caps at 60 chars
 * with an ellipsis. The Domain layer will additionally trim to 120.
 */
function deriveAutoTitle(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) return 'New chat';
  const MAX = 60;
  if (collapsed.length <= MAX) return collapsed.replace(/[.,;:!?]+$/, '');
  return `${collapsed
    .slice(0, MAX)
    .replace(/\s+\S*$/, '')
    .replace(/[.,;:!?]+$/, '')}…`;
}
