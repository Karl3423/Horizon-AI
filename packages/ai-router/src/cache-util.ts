import { createHash } from 'node:crypto';

/**
 * Deterministic JSON serialization: object keys are emitted in sorted order so
 * that two structurally-equal values always produce the same string regardless
 * of key insertion order. Arrays keep their order (it is semantically
 * significant for messages/tools).
 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts = keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`);
  return `{${parts.join(',')}}`;
}

/** SHA-256 hex digest of the stable serialization of `value`. */
export function stableHash(value: unknown): string {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

/**
 * Minimal Map-backed LRU cache with per-entry TTL. Insertion order in a JS Map
 * doubles as recency: on read we re-insert the key to move it to the most-recent
 * position; on overflow we evict the oldest key. Not thread-safe (single-threaded
 * Node), intentionally tiny, zero-dependency.
 */
export class LruTtlCache<V> {
  private readonly store = new Map<string, { value: V; expiresAt: number }>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(opts: { readonly maxEntries?: number; readonly ttlMs?: number } = {}) {
    this.maxEntries = opts.maxEntries && opts.maxEntries > 0 ? opts.maxEntries : 500;
    this.ttlMs = opts.ttlMs && opts.ttlMs > 0 ? opts.ttlMs : 5 * 60_000;
  }

  get size(): number {
    return this.store.size;
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V): void {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  clear(): void {
    this.store.clear();
  }
}
