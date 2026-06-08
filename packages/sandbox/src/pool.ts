import type { Sandbox, SandboxProvider, SandboxSpec } from './provider.js';

/**
 * Simple sandbox pool — acquires sandboxes on demand and destroys
 * after use. A future iteration may keep warm sandboxes per profile.
 */
export class SandboxPool {
  private active = new Set<Sandbox>();

  constructor(
    private readonly provider: SandboxProvider,
    private readonly maxConcurrent = 16,
  ) {}

  get size(): number {
    return this.active.size;
  }

  async acquire(spec: SandboxSpec): Promise<Sandbox> {
    if (this.active.size >= this.maxConcurrent) {
      throw new Error(
        `Sandbox pool exhausted (active=${this.active.size}, max=${this.maxConcurrent})`,
      );
    }
    const sbx = await this.provider.createSandbox(spec);
    this.active.add(sbx);
    return sbx;
  }

  async release(sbx: Sandbox): Promise<void> {
    this.active.delete(sbx);
    await sbx.destroy().catch(() => {});
  }

  async withSandbox<T>(spec: SandboxSpec, fn: (sbx: Sandbox) => Promise<T>): Promise<T> {
    const sbx = await this.acquire(spec);
    try {
      return await fn(sbx);
    } finally {
      await this.release(sbx);
    }
  }

  async drain(): Promise<void> {
    await Promise.all(Array.from(this.active).map((s) => s.destroy().catch(() => {})));
    this.active.clear();
  }
}
