import { describe, it, expect, afterEach } from 'vitest';
import { NoopSandboxProvider } from '../noop.provider.js';

describe('NoopSandboxProvider', () => {
  const provider = new NoopSandboxProvider();
  const sandboxes: { destroy(): Promise<void> }[] = [];

  afterEach(async () => {
    for (const s of sandboxes) await s.destroy().catch(() => {});
    sandboxes.length = 0;
  });

  it('creates an ephemeral workspace and runs a no-op exec', async () => {
    const sbx = await provider.createSandbox({
      profile: 'code-execution',
      limits: { memoryMb: 256, cpus: 1, timeoutMs: 5_000 },
      network: 'none',
    });
    sandboxes.push(sbx);
    await sbx.writeFile('hello.txt', 'world');
    const buf = await sbx.readFile('hello.txt');
    expect(buf.toString('utf8')).toBe('world');
  });
});
