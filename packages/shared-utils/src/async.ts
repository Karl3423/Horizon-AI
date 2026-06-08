/**
 * AsyncIterator utilities for LLM/Tool streaming pipelines.
 */

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new DOMException('Aborted', 'AbortError'));
      },
      { once: true },
    );
  });

export async function* mapAsync<T, U>(
  source: AsyncIterable<T>,
  fn: (item: T) => U | Promise<U>,
): AsyncIterable<U> {
  for await (const item of source) yield await fn(item);
}

export async function* filterAsync<T>(
  source: AsyncIterable<T>,
  predicate: (item: T) => boolean | Promise<boolean>,
): AsyncIterable<T> {
  for await (const item of source) if (await predicate(item)) yield item;
}

export async function collectAsync<T>(source: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of source) out.push(item);
  return out;
}

export async function* batchAsync<T>(
  source: AsyncIterable<T>,
  size: number,
): AsyncIterable<T[]> {
  let buf: T[] = [];
  for await (const item of source) {
    buf.push(item);
    if (buf.length >= size) {
      yield buf;
      buf = [];
    }
  }
  if (buf.length > 0) yield buf;
}

/**
 * Tee an async iterable into N independent streams. Useful for fan-out
 * of streaming LLM responses (e.g., to client + to DB persistence).
 */
export function teeAsync<T>(source: AsyncIterable<T>, n = 2): AsyncIterable<T>[] {
  const queues: T[][] = Array.from({ length: n }, () => []);
  const waiters: Array<(value: IteratorResult<T>) => void> = Array.from(
    { length: n },
    () => () => {},
  );
  let done = false;

  (async () => {
    for await (const item of source) {
      for (let i = 0; i < n; i++) {
        queues[i]?.push(item);
        const w = waiters[i];
        if (w) {
          waiters[i] = () => {};
          w({ value: item, done: false });
        }
      }
    }
    done = true;
    for (let i = 0; i < n; i++) {
      waiters[i]?.({ value: undefined as never, done: true });
    }
  })();

  return Array.from(
    { length: n },
    (_, i): AsyncIterable<T> => ({
      [Symbol.asyncIterator]() {
        return {
          next: () =>
            new Promise<IteratorResult<T>>((resolve) => {
              const q = queues[i];
              if (q && q.length > 0) {
                const v = q.shift() as T;
                resolve({ value: v, done: false });
              } else if (done) {
                resolve({ value: undefined as never, done: true });
              } else {
                waiters[i] = resolve;
              }
            }),
        };
      },
    }),
  );
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label = 'operation'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout after ${ms}ms: ${label}`)), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
