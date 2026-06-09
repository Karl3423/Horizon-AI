import { redactSecrets } from '@horizon/tool-framework';

export interface StreamLogEvent {
  readonly stepId?: string | null;
  readonly stream: 'stdout' | 'stderr' | 'system';
  readonly chunk: string;
  readonly at: string;
}

/**
 * Best-effort redaction of secret-shaped substrings (API keys, bearer tokens,
 * `key=value` pairs, URLs carrying credentials) from a streamed tool-log chunk
 * before it is persisted or streamed to the user.
 */
export function redactLogEvent<E extends { chunk: string }>(event: E): E {
  return { ...event, chunk: redactSecrets(event.chunk) };
}
