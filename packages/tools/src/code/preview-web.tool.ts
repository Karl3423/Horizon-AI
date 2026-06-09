import { createServer } from 'node:net';
import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  /** Entrypoint relative path. Defaults to `index.html`. */
  entrypoint: z.string().min(1).max(512).default('index.html'),
  /** Optional explicit port. When omitted, allocates a random free port in 5000–5999. */
  port: z.number().int().min(1024).max(65535).optional(),
  /** Idle TTL in milliseconds. Defaults to 30 minutes. */
  ttlMs: z
    .number()
    .int()
    .positive()
    .max(2 * 60 * 60 * 1000)
    .optional(),
});

const Output = z.object({
  previewId: z.string(),
  url: z.string(),
  port: z.number(),
  entrypoint: z.string(),
  ttlMs: z.number(),
});

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const PORT_RANGE_START = 5000;
const PORT_RANGE_END = 5999;

/**
 * Starts a long-lived static HTTP server inside the sandbox for the
 * current web project, registers a `LivePreview` (so the sandbox is NOT
 * destroyed at end-of-task), and writes `task.context.codeProject.preview`
 * for the UI to iframe.
 *
 * Implementation notes:
 *  - Uses `python3 -m http.server` as the HTTP daemon (no extra deps).
 *  - Spawns under `nohup … &` and immediately detaches so the exec returns.
 *  - Polls `/<entrypoint>` once with curl to verify the server is up.
 *  - The API exposes `/api/v1/previews/:previewId/*` which proxies to
 *    `http://<sandbox.networkAddress>:<port>/...`.
 */
export const PreviewWebTool = defineTool({
  id: 'preview.web.start',
  name: 'Web Preview Server',
  description:
    'Starts a live HTTP preview server (python3 -m http.server) for a static web project (HTML/CSS/JS, React via CDN, browser games). The sandbox stays alive for ~30 min so the user can interact with the page through a proxied iframe URL. Use only for `kind: "web"` projects after `code.scaffold` — for python/node use `code.run` instead.',
  category: 'code',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'code-execution',
  permissions: ['sandbox.exec', 'fs.read'],
  async execute(ctx, input) {
    if (!ctx.sandbox) throw new Error('No sandbox available');
    if (!ctx.startLivePreview) {
      throw new Error(
        'Live preview is not configured on this worker (livePreviewStarter missing). preview.web.start is unavailable.',
      );
    }
    await ctx.workspace.readFile(input.entrypoint).catch(() => {
      throw new Error(
        `Entrypoint ${input.entrypoint} not found in workspace. Generate it first with code.scaffold (kind: "web") or workspace.write_file.`,
      );
    });

    const port = input.port ?? (await allocateLocalFreePort());
    const ttlMs = input.ttlMs ?? DEFAULT_TTL_MS;

    // Resolve a python3 binary (Noop runs on macOS where python3 is the
    // canonical name; Docker images may ship python instead).
    const binary = await resolveBinary(ctx.sandbox, ['python3', 'python']);
    if (!binary) {
      throw new Error('No python interpreter found in the sandbox to host the preview server.');
    }

    const startCmd = [
      '/bin/bash',
      '-c',
      // Bind to 0.0.0.0 so the host can reach the container's port through
      // the bridge IP. nohup+disown lets the process survive after exec
      // returns. Logs go to _preview.log inside the workspace. Note: we
      // intentionally do NOT `cd` anywhere — `sandbox.exec` already sets
      // the correct cwd (workspaceDir for noop, /workspace for docker).
      `nohup ${binary} -m http.server ${port} --bind 0.0.0.0 > _preview.log 2>&1 & disown; sleep 0.5; echo "started pid=$!"`,
    ];
    ctx.log('system', `Starting preview server on :${port} via ${binary} -m http.server`);
    const startRes = await ctx.sandbox.exec(startCmd);
    if (startRes.exitCode !== 0) {
      throw new Error(
        `Failed to start preview server (exit ${startRes.exitCode}): ${startRes.stderr.slice(0, 500)}`,
      );
    }

    // Hard health-probe: the server MUST respond on the bound port before
    // we register the LivePreview — otherwise the user would get a tombstone
    // URL that always 502s. If curl is missing or the loop fails, we read
    // _preview.log (best-effort) so the error message is actionable.
    const probe = await ctx.sandbox.exec([
      '/bin/bash',
      '-c',
      `for i in 1 2 3 4 5 6 7 8 9 10; do curl -fsS -o /dev/null "http://127.0.0.1:${port}/${input.entrypoint}" && exit 0; sleep 0.3; done; exit 1`,
    ]);
    if (probe.exitCode !== 0) {
      let serverLog = '';
      try {
        const { content } = await ctx.workspace.readFile('_preview.log');
        if (content && content.length > 0) {
          serverLog = `\n\n_preview.log:\n${content.slice(-1500)}`;
        }
      } catch {
        // log file missing — server probably never started
      }
      throw new Error(
        `Preview server did not become reachable on :${port} after ~3s. ` +
          `The python http.server failed to bind or crashed.${serverLog}`,
      );
    }
    ctx.log('system', `preview server responding on :${port}`);

    const preview = await ctx.startLivePreview({
      port,
      entrypoint: input.entrypoint,
      ttlMs,
    });

    if (ctx.mergeTaskContext) {
      ctx.mergeTaskContext({
        codeProject: {
          kind: 'web',
          entrypoint: input.entrypoint,
          preview: {
            previewId: preview.previewId,
            url: preview.url,
            port,
            expiresAt: new Date(Date.now() + ttlMs).toISOString(),
          },
        },
      });
    }

    return {
      previewId: preview.previewId,
      url: preview.url,
      port,
      entrypoint: input.entrypoint,
      ttlMs,
    };
  },
});

async function resolveBinary(
  sandbox: { exec: (cmd: string[]) => Promise<{ exitCode: number }> },
  candidates: ReadonlyArray<string>,
): Promise<string | null> {
  for (const bin of candidates) {
    if (bin.startsWith('/')) return bin;
    try {
      const r = await sandbox.exec(['/bin/sh', '-c', `command -v ${bin} >/dev/null 2>&1`]);
      if (r.exitCode === 0) return bin;
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Allocate a free TCP port in the configured preview range (5000–5999)
 * by trying random ports in that range. We probe on the host because
 * for the noop sandbox the host IS where the server binds; for Docker
 * the bridge namespace is separate but ports in that range are
 * extremely unlikely to collide with the host's bridge ports.
 */
async function allocateLocalFreePort(): Promise<number> {
  for (let i = 0; i < 25; i++) {
    const candidate =
      Math.floor(Math.random() * (PORT_RANGE_END - PORT_RANGE_START + 1)) + PORT_RANGE_START;
    if (await isPortFree(candidate)) return candidate;
  }
  // Fall back to ephemeral.
  return new Promise<number>((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, () => {
      const addr = srv.address();
      const p = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(p));
    });
  });
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.unref();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    try {
      srv.listen(port, '127.0.0.1');
    } catch {
      resolve(false);
    }
  });
}
