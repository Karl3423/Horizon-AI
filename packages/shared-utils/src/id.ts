import { customAlphabet, nanoid } from 'nanoid';
import { ulid } from 'ulid';

/**
 * Strongly typed branded identifiers for domain aggregates.
 *
 * Prefer ULID for ordered, sortable IDs (great for DB indexes & pagination).
 * Use NanoID for short opaque tokens (sessions, share-links).
 */

declare const __brand: unique symbol;
export type Brand<T, B> = T & { readonly [__brand]: B };

export type UserId = Brand<string, 'UserId'>;
export type ChatId = Brand<string, 'ChatId'>;
export type MessageId = Brand<string, 'MessageId'>;
export type TaskId = Brand<string, 'TaskId'>;
export type StepId = Brand<string, 'StepId'>;
export type FileId = Brand<string, 'FileId'>;
export type MemoryId = Brand<string, 'MemoryId'>;
export type AgentExecutionId = Brand<string, 'AgentExecutionId'>;
export type ToolExecutionId = Brand<string, 'ToolExecutionId'>;
export type SandboxId = Brand<string, 'SandboxId'>;
export type SessionId = Brand<string, 'SessionId'>;
export type RequestId = Brand<string, 'RequestId'>;

export const newUlid = (): string => ulid();
export const newNanoId = (size = 21): string => nanoid(size);

const shortAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const shortIdGen = customAlphabet(shortAlphabet, 12);
export const newShortId = (): string => shortIdGen();

export const newUserId = (): UserId => `usr_${newUlid()}` as UserId;
export const newChatId = (): ChatId => `cht_${newUlid()}` as ChatId;
export const newMessageId = (): MessageId => `msg_${newUlid()}` as MessageId;
export const newTaskId = (): TaskId => `tsk_${newUlid()}` as TaskId;
export const newStepId = (): StepId => `stp_${newUlid()}` as StepId;
export const newFileId = (): FileId => `fil_${newUlid()}` as FileId;
export const newMemoryId = (): MemoryId => `mem_${newUlid()}` as MemoryId;
export const newAgentExecutionId = (): AgentExecutionId =>
  `aex_${newUlid()}` as AgentExecutionId;
export const newToolExecutionId = (): ToolExecutionId =>
  `tex_${newUlid()}` as ToolExecutionId;
export const newSandboxId = (): SandboxId => `sbx_${newUlid()}` as SandboxId;
export const newSessionId = (): SessionId => `ses_${newUlid()}` as SessionId;
export const newRequestId = (): RequestId => `req_${newNanoId(16)}` as RequestId;
