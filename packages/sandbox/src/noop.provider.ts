import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { newSandboxId, type SandboxId } from '@horizon/shared-utils';
import type {
  ExecOptions,
  ExecResult,
  LogChunk,
  Sandbox,
  SandboxProvider,
  SandboxSpec,
} from './provider.js';

/**
 * NoopSandboxProvider — for unit tests / dev environments without Docker.
 * Runs commands on the host (UNSAFE for production). Only enabled
 * when SANDBOX_PROVIDER=noop.
 */
export class NoopSandboxProvider implements SandboxProvider {
  readonly id = 'noop' as const;
  private readonly sandboxes = new Map<SandboxId, NoopSandbox>();

  constructor(private readonly workspaceRoot: string) {}

  async healthCheck() {
    return { ok: true, info: { provider: 'noop' } };
  }

  async createSandbox(spec: SandboxSpec): Promise<Sandbox> {
    const id = newSandboxId();
    const useTaskWs = Boolean(spec.taskWorkspaceDir);
    const dir = useTaskWs
      ? (spec.taskWorkspaceDir as string)
      : path.join(this.workspaceRoot, id);
    await mkdir(dir, { recursive: true });
    const sbx = new NoopSandbox(id, spec.profile, dir, spec.limits.timeoutMs, useTaskWs);
    this.sandboxes.set(id, sbx);
    return sbx;
  }

  async destroySandbox(id: SandboxId): Promise<void> {
    const s = this.sandboxes.get(id);
    if (s) {
      await s.destroy();
      this.sandboxes.delete(id);
    }
  }
}

class NoopSandbox implements Sandbox {
  // Noop runs commands on the host, so anything bound on a port from
  // inside a noop "sandbox" is reachable via localhost.
  readonly networkAddress = '127.0.0.1';

  constructor(
    readonly id: SandboxId,
    readonly profile: string,
    readonly workspaceDir: string,
    private readonly timeoutMs: number,
    private readonly externallyOwned = false,
  ) {}

  async exec(cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
    const startedAt = Date.now();
    return await new Promise<ExecResult>((resolve, reject) => {
      const [bin, ...args] = cmd;
      if (!bin) {
        reject(new Error('Empty command'));
        return;
      }
      const env = buildHostEnv(opts.env);
      const child = spawn(bin, args, {
        cwd: opts.cwd ?? this.workspaceDir,
        env,
        timeout: this.timeoutMs,
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c: Buffer) => {
        stdout += c.toString('utf8');
      });
      child.stderr.on('data', (c: Buffer) => {
        stderr += c.toString('utf8');
      });
      // Always close stdin when caller provided it (even as empty string).
      // An empty payload + EOF makes blocking reads like Python `input()` or
      // Node `readline` fail fast with EOFError / null instead of hanging
      // for the full sandbox timeout.
      if (opts.stdin !== undefined) {
        child.stdin.end(typeof opts.stdin === 'string' ? opts.stdin : opts.stdin);
      }
      child.on('close', (code, signal) =>
        resolve({
          exitCode: code ?? -1,
          stdout,
          stderr,
          durationMs: Date.now() - startedAt,
          timedOut: signal === 'SIGTERM',
        }),
      );
      child.on('error', reject);
    });
  }

  async writeFile(filePath: string, content: Buffer | string): Promise<void> {
    const full = path.join(this.workspaceDir, filePath);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }

  readFile(filePath: string): Promise<Buffer> {
    return readFile(path.join(this.workspaceDir, filePath));
  }

  async listFiles(subdir = '.') {
    const dir = path.join(this.workspaceDir, subdir);
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      return await Promise.all(
        entries.map(async (e) => {
          const st = await stat(path.join(dir, e.name));
          return { name: e.name, sizeBytes: st.size, isDir: e.isDirectory() };
        }),
      );
    } catch {
      return [];
    }
  }

  async *streamLogs(_signal?: AbortSignal): AsyncIterable<LogChunk> {
    // No-op: noop sandbox does not have a persistent log stream.
    return;
  }

  async destroy(): Promise<void> {
    if (this.externallyOwned) return; // task workspace lifecycle is managed elsewhere
    await rm(this.workspaceDir, { recursive: true, force: true });
  }
}

/**
 * Compose the environment used by host-spawned commands. Two macOS
 * specific fixups make python3/clang work out of the box even when
 * the worker was launched from a shell that did not source the user
 * profile (which is the common case for nvm-managed dev shells):
 *
 *   1. If `DEVELOPER_DIR` is missing, derive it from `xcode-select -p`
 *      so the system `/usr/bin/python3` stub does not crash with
 *      `xcrun: error: missing DEVELOPER_DIR path`.
 *   2. If a Homebrew prefix exists, prepend its `bin` to `PATH` so
 *      we pick up real interpreters (python3.x, node) instead of the
 *      Xcode shims.
 */
function buildHostEnv(overrides?: Record<string, string>): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = { ...process.env, ...overrides };
  if (process.platform === 'darwin') {
    // Overwrite DEVELOPER_DIR if it points at a non-existent path —
    // common when xcode-select still references an uninstalled Xcode.
    if (!base.DEVELOPER_DIR || !existsSync(base.DEVELOPER_DIR)) {
      const detected = detectDeveloperDir();
      if (detected) base.DEVELOPER_DIR = detected;
      else delete base.DEVELOPER_DIR;
    }
    const brewBins = ['/opt/homebrew/bin', '/usr/local/bin'].filter((p) => existsSync(p));
    if (brewBins.length > 0) {
      const cur = base.PATH ?? '';
      const parts = cur.split(':').filter(Boolean);
      for (const b of brewBins) {
        if (!parts.includes(b)) parts.unshift(b);
      }
      base.PATH = parts.join(':');
    }
  }
  return base;
}

let cachedDeveloperDir: string | null | undefined;

/**
 * Returns a Developer Dir that actually exists on disk. On many dev
 * machines `xcode-select -p` still points at a stale Xcode path the
 * user has long since uninstalled (e.g. `/Applications/Xcode.app/...`),
 * which makes `/usr/bin/python3` crash with
 * `xcrun: error: missing DEVELOPER_DIR path: <...>` — exactly the
 * symptom we saw in the worker logs. So we accept `xcode-select -p`
 * only when that path is present; otherwise we fall back to the
 * Command Line Tools install at `/Library/Developer/CommandLineTools`.
 */
function detectDeveloperDir(): string | null {
  if (cachedDeveloperDir !== undefined) return cachedDeveloperDir;
  const candidates: string[] = [];
  try {
    const res = spawnSync('xcode-select', ['-p'], { encoding: 'utf8' });
    if (res.status === 0) {
      const out = (res.stdout ?? '').trim();
      if (out.length > 0) candidates.push(out);
    }
  } catch {
    /* ignore */
  }
  candidates.push('/Library/Developer/CommandLineTools');
  for (const c of candidates) {
    if (existsSync(c)) {
      cachedDeveloperDir = c;
      return c;
    }
  }
  cachedDeveloperDir = null;
  return null;
}
