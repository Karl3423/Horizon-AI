import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NoopSandboxProvider } from '../noop.provider.js';

describe('NoopSandboxProvider', () => {
  const workspaceRoot = mkdtempSync(path.join(tmpdir(), 'horizon-noop-'));
  const provider = new NoopSandboxProvider(workspaceRoot);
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
