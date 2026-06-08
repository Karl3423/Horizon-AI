import type { Redis } from 'ioredis';
import type { TaskId } from '@horizon/shared-utils';

/**
 * Live tool/agent log streaming via Redis Streams.
 * Producers (worker) append log chunks; consumers (API gateway)
 * tail with XREAD blocking calls and forward via Socket.io.
 */

const STREAM_PREFIX = 'horizon:logs:task:';
const MAX_LEN = 10_000;

export interface LogChunk {
  readonly stepId: string | null;
  readonly stream: 'stdout' | 'stderr' | 'system';
  readonly chunk: string;
  readonly at: string;
}

export class TaskLogStream {
  constructor(private readonly redis: Redis) {}

  async append(taskId: TaskId, log: LogChunk): Promise<void> {
    await this.redis.xadd(
      `${STREAM_PREFIX}${taskId}`,
      'MAXLEN',
      '~',
      MAX_LEN,
      '*',
      'stepId',
      log.stepId ?? '',
      'stream',
      log.stream,
      'chunk',
      log.chunk,
      'at',
      log.at,
    );
  }

  /**
   * Asynchronously tails a task's log stream until `signal` aborts or
   * a terminal marker is observed. Yields parsed log chunks.
   */
  async *tail(
    taskId: TaskId,
    opts: { fromId?: string; blockMs?: number; signal?: AbortSignal } = {},
  ): AsyncIterable<{ id: string; log: LogChunk }> {
    let lastId = opts.fromId ?? '0-0';
    const blockMs = opts.blockMs ?? 5_000;
    while (!opts.signal?.aborted) {
      const result = (await this.redis.xread(
        'BLOCK',
        blockMs,
        'STREAMS',
        `${STREAM_PREFIX}${taskId}`,
        lastId,
      )) as Array<[string, Array<[string, string[]]>]> | null;
      if (!result) continue;
      for (const [, entries] of result) {
        for (const [id, fields] of entries) {
          lastId = id;
          const map = Object.fromEntries(
            fields.reduce<Array<[string, string]>>((acc, _, i, arr) => {
              if (i % 2 === 0) acc.push([arr[i] ?? '', arr[i + 1] ?? '']);
              return acc;
            }, []),
          );
          yield {
            id,
            log: {
              stepId: map.stepId || null,
              stream: (map.stream as LogChunk['stream']) ?? 'system',
              chunk: map.chunk ?? '',
              at: map.at ?? new Date().toISOString(),
            },
          };
        }
      }
    }
  }
}
