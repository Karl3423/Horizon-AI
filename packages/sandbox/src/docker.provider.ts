import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PassThrough, type Readable, type Writable } from 'node:stream';
import { AppError, type SandboxId, TimeoutError, newSandboxId } from '@horizon/shared-utils';
import Docker, { type Container } from 'dockerode';
import tar from 'tar-stream';
import type {
  ExecOptions,
  ExecResult,
  LogChunk,
  Sandbox,
  SandboxProvider,
  SandboxSpec,
} from './provider.js';

export interface DockerProviderConfig {
  readonly socketPath?: string;
  readonly host?: string;
  readonly baseImage: string;
  readonly workspaceRoot: string;
  readonly defaultUser?: string;
  readonly imagePullOnMissing?: boolean;
}

/**
 * DockerSandboxProvider — implements `SandboxProvider` via dockerode.
 *
 * Security posture:
 *  - ReadOnlyRootfs=true; only the per-task /workspace is writable (tmpfs by default).
 *  - Drops ALL capabilities, no privileged mode.
 *  - PIDs/Memory/CPU/Disk caps enforced via HostConfig.
 *  - Network mode: none / horizon-egress (custom network) / bridge.
 *  - Auto-removed on stop. No persistent state across executions.
 */
export class DockerSandboxProvider implements SandboxProvider {
  readonly id = 'docker' as const;
  private readonly docker: Docker;
  private readonly sandboxes = new Map<SandboxId, DockerSandbox>();

  constructor(private readonly cfg: DockerProviderConfig) {
    this.docker = new Docker(
      cfg.socketPath ? { socketPath: cfg.socketPath } : cfg.host ? parseDockerHost(cfg.host) : {},
    );
  }

  async healthCheck() {
    try {
      const info = await this.docker.info();
      return {
        ok: true,
        info: {
          containers: info.Containers,
          serverVersion: info.ServerVersion,
          memTotal: info.MemTotal,
        },
      };
    } catch (e) {
      return { ok: false, info: { error: String(e) } };
    }
  }

  async createSandbox(spec: SandboxSpec): Promise<Sandbox> {
    const id = newSandboxId();
    const useTaskWorkspace = Boolean(spec.taskWorkspaceDir);
    const workspaceDir = useTaskWorkspace
      ? (spec.taskWorkspaceDir as string)
      : path.join(this.cfg.workspaceRoot, id);
    await mkdir(workspaceDir, { recursive: true, mode: 0o770 });

    if (spec.workspaceFiles) {
      for (const f of spec.workspaceFiles) {
        const filePath = path.join(workspaceDir, f.path);
        await mkdir(path.dirname(filePath), { recursive: true });
        await writeFile(
          filePath,
          typeof f.content === 'string' ? Buffer.from(f.content, 'utf8') : f.content,
        );
      }
    }

    const image = spec.baseImage ?? this.cfg.baseImage;
    if (this.cfg.imagePullOnMissing) await ensureImage(this.docker, image);

    const env = Object.entries(spec.env ?? {}).map(([k, v]) => `${k}=${v}`);

    const container = await this.docker.createContainer({
      Image: image,
      name: `horizon-sbx-${id}`,
      Tty: false,
      OpenStdin: false,
      User: this.cfg.defaultUser ?? 'horizon',
      WorkingDir: '/workspace',
      Env: env,
      Labels: {
        'horizon.sandbox': 'true',
        'horizon.sandbox.id': id,
        'horizon.sandbox.profile': spec.profile,
        ...spec.labels,
      },
      Cmd: ['/bin/bash', '-l', '-c', 'sleep infinity'],
      HostConfig: {
        AutoRemove: true,
        ReadonlyRootfs: true,
        NetworkMode: dockerNetworkMode(spec.network),
        Memory: spec.limits.memoryMb * 1024 * 1024,
        MemorySwap: spec.limits.memoryMb * 1024 * 1024,
        NanoCpus: Math.floor(spec.limits.cpus * 1e9),
        PidsLimit: spec.limits.pids ?? 256,
        SecurityOpt: ['no-new-privileges:true'],
        CapDrop: ['ALL'],
        Tmpfs: useTaskWorkspace
          ? {
              '/tmp': 'rw,nosuid,nodev,size=64m',
              '/home/horizon': 'rw,nosuid,nodev,size=64m',
            }
          : {
              '/workspace': `rw,nosuid,nodev,exec,size=${(spec.limits.tmpfsMb ?? 512) * 1024 * 1024}`,
              '/tmp': 'rw,nosuid,nodev,size=64m',
              '/home/horizon': 'rw,nosuid,nodev,size=64m',
            },
        Binds: useTaskWorkspace
          ? [`${workspaceDir}:/workspace:rw`]
          : [`${workspaceDir}:/sandbox/host:ro`],
        LogConfig: { Type: 'json-file', Config: { 'max-size': '10m', 'max-file': '3' } },
      },
    });

    await container.start();

    // Probe the container's bridge IP for the API proxy. Best-effort: if
    // inspect fails or the chosen network doesn't expose an IP (e.g.
    // network=none), we leave networkAddress undefined.
    let networkAddress: string | undefined;
    try {
      const info = await container.inspect();
      const networks = info.NetworkSettings?.Networks ?? {};
      // Prefer the explicitly chosen network mode, then any non-empty IP.
      const direct = info.NetworkSettings?.IPAddress;
      if (direct && direct.length > 0) {
        networkAddress = direct;
      } else {
        for (const net of Object.values(networks)) {
          const ip = (net as { IPAddress?: string }).IPAddress;
          if (ip && ip.length > 0) {
            networkAddress = ip;
            break;
          }
        }
      }
    } catch {
      // ignore — long-lived preview sandboxes can still work via published ports
    }

    const sbx = new DockerSandbox({
      id,
      profile: spec.profile,
      workspaceDir,
      container,
      timeoutMs: spec.limits.timeoutMs,
      ...(networkAddress && { networkAddress }),
    });
    this.sandboxes.set(id, sbx);
    return sbx;
  }

  async destroySandbox(id: SandboxId): Promise<void> {
    const s = this.sandboxes.get(id);
    if (!s) return;
    await s.destroy();
    this.sandboxes.delete(id);
  }
}

function dockerNetworkMode(p: SandboxSpec['network']): string {
  switch (p) {
    case 'none':
      return 'none';
    case 'egress-allowlist':
      return 'horizon-egress';
    case 'full':
      return 'bridge';
  }
}

function parseDockerHost(host: string): Docker.DockerOptions {
  const url = new URL(host);
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 2375,
    protocol: (url.protocol.replace(':', '') as 'http' | 'https' | 'ssh') || 'http',
  };
}

async function ensureImage(docker: Docker, image: string): Promise<void> {
  try {
    await docker.getImage(image).inspect();
  } catch {
    const stream = await docker.pull(image);
    await new Promise<void>((resolve, reject) => {
      docker.modem.followProgress(stream, (err) => (err ? reject(err) : resolve()));
    });
  }
}

class DockerSandbox implements Sandbox {
  readonly id: SandboxId;
  readonly profile: string;
  readonly workspaceDir: string;
  readonly networkAddress?: string;
  private readonly container: Container;
  private readonly timeoutMs: number;
  private destroyed = false;

  constructor(args: {
    id: SandboxId;
    profile: string;
    workspaceDir: string;
    container: Container;
    timeoutMs: number;
    networkAddress?: string;
  }) {
    this.id = args.id;
    this.profile = args.profile;
    this.workspaceDir = args.workspaceDir;
    this.container = args.container;
    this.timeoutMs = args.timeoutMs;
    if (args.networkAddress) this.networkAddress = args.networkAddress;
  }

  async exec(cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
    if (this.destroyed) throw new AppError('Sandbox already destroyed');
    const startedAt = Date.now();
    const env = Object.entries(opts.env ?? {}).map(([k, v]) => `${k}=${v}`);

    // Always attach stdin and close it (with caller payload or EOF) so
    // blocking reads inside the container (`input()`, readline) terminate
    // instead of hanging for the full timeout.
    const hasStdin = opts.stdin !== undefined;
    const exec = await this.container.exec({
      Cmd: cmd,
      AttachStdout: true,
      AttachStderr: true,
      AttachStdin: true,
      Tty: false,
      Env: env.length > 0 ? env : undefined,
      WorkingDir: opts.cwd ?? '/workspace',
      User: opts.user ?? undefined,
    });

    const stream = (await exec.start({ hijack: true, stdin: true })) as Readable & {
      end?: () => void;
    };
    const stdoutBuf: Buffer[] = [];
    const stderrBuf: Buffer[] = [];
    const stdoutSink = new PassThrough();
    const stderrSink = new PassThrough();
    stdoutSink.on('data', (c: Buffer) => stdoutBuf.push(c));
    stderrSink.on('data', (c: Buffer) => stderrBuf.push(c));
    this.container.modem.demuxStream(
      stream,
      stdoutSink as unknown as Writable,
      stderrSink as unknown as Writable,
    );

    if ('end' in stream && typeof stream.end === 'function') {
      const payload = hasStdin
        ? typeof opts.stdin === 'string'
          ? Buffer.from(opts.stdin)
          : opts.stdin
        : undefined;
      (stream as unknown as { end: (chunk?: unknown) => void }).end(payload);
    }

    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      void this.container.kill({ signal: 'SIGKILL' }).catch(() => {});
    }, this.timeoutMs);

    const onAbort = () => {
      timedOut = true;
      clearTimeout(timeout);
      void this.container.kill({ signal: 'SIGKILL' }).catch(() => {});
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    await new Promise<void>((resolve) => stream.on('end', () => resolve()));
    clearTimeout(timeout);
    opts.signal?.removeEventListener('abort', onAbort);

    if (timedOut) throw new TimeoutError(`Sandbox exec timed out after ${this.timeoutMs}ms`);

    const info = await exec.inspect();
    const maxBytes = opts.maxOutputBytes ?? 5_000_000;
    const stdout = Buffer.concat(stdoutBuf).subarray(0, maxBytes).toString('utf8');
    const stderr = Buffer.concat(stderrBuf).subarray(0, maxBytes).toString('utf8');

    return {
      exitCode: info.ExitCode ?? -1,
      stdout,
      stderr,
      durationMs: Date.now() - startedAt,
      timedOut: false,
    };
  }

  async writeFile(filePath: string, content: Buffer | string): Promise<void> {
    const pack = tar.pack();
    const buf = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    pack.entry({ name: filePath, size: buf.length, mode: 0o644 }, buf);
    pack.finalize();
    await this.container.putArchive(pack, { path: '/workspace' });
    const absLocal = path.join(this.workspaceDir, filePath);
    await mkdir(path.dirname(absLocal), { recursive: true });
    await writeFile(absLocal, buf);
  }

  async readFile(filePath: string): Promise<Buffer> {
    const stream = await this.container.getArchive({ path: `/workspace/${filePath}` });
    const extract = tar.extract();
    const chunks: Buffer[] = [];
    return await new Promise<Buffer>((resolve, reject) => {
      extract.on('entry', (_header, dataStream, next) => {
        dataStream.on('data', (c: Buffer) => chunks.push(c));
        dataStream.on('end', () => next());
        dataStream.resume();
      });
      extract.on('finish', () => resolve(Buffer.concat(chunks)));
      extract.on('error', reject);
      (stream as Readable).pipe(extract);
    });
  }

  async listFiles(
    subdir = '.',
  ): Promise<readonly { name: string; sizeBytes: number; isDir: boolean }[]> {
    const dir = path.join(this.workspaceDir, subdir);
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      const out = await Promise.all(
        entries.map(async (e) => {
          const full = path.join(dir, e.name);
          const st = await stat(full).catch(() => null);
          return {
            name: e.name,
            sizeBytes: st?.size ?? 0,
            isDir: e.isDirectory(),
          };
        }),
      );
      return out;
    } catch {
      return [];
    }
  }

  async *streamLogs(signal?: AbortSignal): AsyncIterable<LogChunk> {
    const stream = (await this.container.logs({
      follow: true,
      stdout: true,
      stderr: true,
      timestamps: false,
    })) as unknown as Readable;
    const stdoutSink = new PassThrough();
    const stderrSink = new PassThrough();
    this.container.modem.demuxStream(
      stream,
      stdoutSink as unknown as Writable,
      stderrSink as unknown as Writable,
    );

    const queue: LogChunk[] = [];
    const waiters: Array<() => void> = [];
    let done = false;

    const push = (s: 'stdout' | 'stderr') => (c: Buffer) => {
      queue.push({ stream: s, data: c.toString('utf8'), at: new Date() });
      waiters.shift()?.();
    };
    stdoutSink.on('data', push('stdout'));
    stderrSink.on('data', push('stderr'));
    stream.on('end', () => {
      done = true;
      while (waiters.length) waiters.shift()?.();
    });
    signal?.addEventListener('abort', () => {
      done = true;
      stream.destroy();
      while (waiters.length) waiters.shift()?.();
    });

    while (!done || queue.length > 0) {
      if (queue.length === 0) {
        await new Promise<void>((resolve) => waiters.push(resolve));
        continue;
      }
      const item = queue.shift();
      if (item) yield item;
    }
  }

  async destroy(): Promise<void> {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      await this.container.stop({ t: 1 });
    } catch {
      /* ignore — autoremove handles it */
    }
    try {
      await rm(this.workspaceDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}
