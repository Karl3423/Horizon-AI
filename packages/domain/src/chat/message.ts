import {
  type ChatId,
  type FileId,
  type MessageId,
  type TaskId,
  newMessageId,
} from '@horizon/shared-utils';
import { ValueObject } from '../shared/value-object.js';

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export type MessageContentPart =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'image'; readonly fileId: FileId; readonly mime: string }
  | {
      readonly type: 'file';
      readonly fileId: FileId;
      readonly name: string;
      readonly mime: string;
      readonly sizeBytes: number;
    }
  | {
      readonly type: 'tool_call';
      readonly toolId: string;
      readonly input: Record<string, unknown>;
    }
  | {
      readonly type: 'tool_result';
      readonly toolId: string;
      readonly output: unknown;
      readonly error?: string;
    };

export class MessageContent extends ValueObject<{ parts: readonly MessageContentPart[] }> {
  private constructor(parts: readonly MessageContentPart[]) {
    super({ parts });
  }

  static fromText(text: string): MessageContent {
    return new MessageContent([{ type: 'text', text }]);
  }

  static fromParts(parts: readonly MessageContentPart[]): MessageContent {
    if (parts.length === 0) throw new Error('Message must have at least one part');
    return new MessageContent([...parts]);
  }

  get parts(): readonly MessageContentPart[] {
    return this.props.parts;
  }

  get text(): string {
    return this.props.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join('');
  }
}

export interface MessageProps {
  readonly chatId: ChatId;
  readonly role: MessageRole;
  readonly content: MessageContent;
  readonly taskId: TaskId | null;
  readonly createdAt: Date;
}

export class Message {
  private constructor(
    public readonly id: MessageId,
    public readonly props: MessageProps,
  ) {}

  static create(input: {
    chatId: ChatId;
    role: MessageRole;
    content: MessageContent;
    taskId?: TaskId | null;
  }): Message {
    return new Message(newMessageId(), {
      chatId: input.chatId,
      role: input.role,
      content: input.content,
      taskId: input.taskId ?? null,
      createdAt: new Date(),
    });
  }

  static restore(id: MessageId, props: MessageProps): Message {
    return new Message(id, props);
  }
}
