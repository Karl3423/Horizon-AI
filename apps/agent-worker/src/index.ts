import { createHash } from 'node:crypto';
import { readFile as fsReadFile } from 'node:fs/promises';
import { extname } from 'node:path';
import type { Readable } from 'node:stream';
import {
  AgentOrchestrator,
  DefaultSelfHealingPolicy,
  LocalWorkspaceFactory,
  PlanExecutor,
  SandboxExecutionProvider,
  StepRunner,
  WorkspaceRegistry,
} from '@horizon/agent-runtime';
import { PlannerAgent, ValidationAgent } from '@horizon/agents';
import {
  AIRouter,
  AnthropicProvider,
  MistralProvider,
  OllamaProvider,
  OpenAIImagesProvider,
  OpenAIProvider,
} from '@horizon/ai-router';
import {
  FilePortAdapter,
  MessagePortAdapter,
  TaskPortAdapter,
  createPrisma,
  disconnectPrisma,
} from '@horizon/database';
import { File as DomainFile, Message, MessageContent } from '@horizon/domain';
import type { MessageContentPart } from '@horizon/domain';
import type { Task } from '@horizon/domain';
import { createLogger } from '@horizon/observability';
import {
  QUEUE_NAMES,
  RedisEventBus,
  TaskLogStream,
  createWorker,
  disconnectAllRedis,
  getQueueRedis,
  getRedis,
} from '@horizon/queue';
import type { AgentTaskJobData } from '@horizon/queue';
import {
  DockerSandboxProvider,
  NoopSandboxProvider,
  RedisLivePreviewRegistry,
  type Sandbox,
  type SandboxProvider,
} from '@horizon/sandbox';
import { loadConfig } from '@horizon/shared-config';
import type { ChatId, FileId } from '@horizon/shared-utils';
import { type TaskId, type UserId, newUserId } from '@horizon/shared-utils';
import { S3FileStorage } from '@horizon/storage';
import { redactSecrets } from '@horizon/tool-framework';
import { registerAllTools } from '@horizon/tools';
import {
  DEFAULT_GRANTED_PERMISSIONS,
  PermissionedToolRegistry,
} from './security/permissioned-registry.js';
import { redactLogEvent } from './security/redacting-logger.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger({
    level: config.LOG_LEVEL,
    service: 'horizon-agent-worker',
    pretty: config.NODE_ENV !== 'production',
  });

  const prisma = createPrisma({ databaseUrl: config.DATABASE_URL });
  await prisma.$connect();
  const tasks = new TaskPortAdapter(prisma);
  const files = new FilePortAdapter(prisma);
  const messages = new MessagePortAdapter(prisma);
  const storage = new S3FileStorage({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    accessKey: config.S3_ACCESS_KEY,
    secretKey: config.S3_SECRET_KEY,
    bucket: config.S3_BUCKET,
    forcePathStyle: config.S3_FORCE_PATH_STYLE,
  });

  const aiRouter = new AIRouter({
    providers: [
      new OpenAIProvider({ apiKey: config.OPENAI_API_KEY ?? '' }),
      new AnthropicProvider({ apiKey: config.ANTHROPIC_API_KEY ?? '' }),
      new MistralProvider({ apiKey: config.MISTRAL_API_KEY ?? '' }),
      new OllamaProvider({ host: config.OLLAMA_HOST ?? 'http://localhost:11434' }),
    ],
    imagesProvider: new OpenAIImagesProvider({ apiKey: config.OPENAI_API_KEY ?? '' }),
  });

  const registry = new PermissionedToolRegistry(() => DEFAULT_GRANTED_PERMISSIONS);
  registerAllTools(registry, {
    ...(config.TAVILY_API_KEY && { tavilyApiKey: config.TAVILY_API_KEY }),
    ...(config.SERPER_API_KEY && { serperApiKey: config.SERPER_API_KEY }),
    aiRouter,
  });

  const sandboxProvider: SandboxProvider =
    config.SANDBOX_PROVIDER === 'docker'
      ? new DockerSandboxProvider({
          baseImage: config.SANDBOX_BASE_IMAGE,
          workspaceRoot: config.SANDBOX_WORKSPACE_ROOT,
          ...(config.DOCKER_HOST && { dockerHost: config.DOCKER_HOST }),
        })
      : new NoopSandboxProvider(config.SANDBOX_WORKSPACE_ROOT);

  // ExecutionProvider facade over the SandboxProvider — tools keep using
  // `ctx.sandbox` directly (same lifecycle, less ceremony) but the
  // facade satisfies the user-requested ExecutionProvider interface so
  // future autonomous-loop callers have an injection point.
  const executionProvider = new SandboxExecutionProvider(sandboxProvider);
  void executionProvider; // injection point — see SandboxExecutionProvider for run(req)

  const logStream = new TaskLogStream(getRedis(config.REDIS_URL, config.REDIS_CACHE_DB));

  const livePreviewRedis = getRedis(config.REDIS_URL, config.REDIS_CACHE_DB);
  const livePreviewRegistry = new RedisLivePreviewRegistry(livePreviewRedis);
  // Where the API serves /api/v1/previews/:id from. Falls back to local
  // dev: http://localhost:3001 + /api/v1.
  const apiBaseUrl = (config.API_URL ?? 'http://localhost:3001').replace(/\/$/, '');

  const workspaceFactory = new LocalWorkspaceFactory(config.WORKSPACE_ROOT);
  const workspaceRegistry = new WorkspaceRegistry();

  const eventPub = getRedis(config.REDIS_URL, config.REDIS_CACHE_DB);
  const eventSub = getRedis(config.REDIS_URL, config.REDIS_CACHE_DB, {
    lazyConnect: false,
  }).duplicate();
  await eventSub.connect().catch(() => {});
  const eventBus = new RedisEventBus(eventPub, eventSub);

  const planner = new PlannerAgent(aiRouter, registry);
  const validator = new ValidationAgent(aiRouter);

  const stepRunner = new StepRunner({
    registry,
    logger,
    streamLogger: {
      append: (e) => logStream.append((e.stepId ?? 'unknown') as TaskId, redactLogEvent(e)),
    },
    fileRegister: {
      async attachToTask() {
        /* no-op for now; we already attach via task_files association in saveTask */
      },
      async createFileRecord(input) {
        await files.save({
          ...input,
          id: input.id as never,
          ownerId: input.ownerId,
          isPublic: false,
          createdAt: new Date(),
        } as never);
      },
    },
    toolExecutionLogger: {
      async log() {
        /* persisted by domain side */
      },
    },
    contextBuilder: (extra) => {
      const taskId = (extra.taskId ?? ('unknown' as TaskId)) as TaskId;
      const stepId = extra.stepId ?? 'unknown';
      const workspace = workspaceRegistry.require(taskId);
      return {
        taskId,
        userId: (extra.userId ?? newUserId()) as UserId,
        ...(extra.chatId !== undefined && { chatId: extra.chatId }),
        stepId,
        logger,
        streamLogger: { append: (e) => logStream.append(taskId, redactLogEvent(e)) },
        storage,
        sandboxProvider,
        workspace,
        fileRegister: {
          async attachToTask() {},
          async createFileRecord() {},
        },
        ...(extra.sandbox && { sandbox: extra.sandbox }),
        ...(extra.signal && { signal: extra.signal }),
        ...(extra.taskContextSink && { taskContextSink: extra.taskContextSink }),
        livePreviewStarter: {
          async start(input: {
            sandbox: Sandbox;
            taskId: TaskId;
            userId: UserId;
            chatId: string | null;
            port: number;
            entrypoint: string;
            ttlMs?: number;
          }) {
            const host = input.sandbox.networkAddress ?? '127.0.0.1';
            const preview = await livePreviewRegistry.create({
              taskId: input.taskId,
              chatId: input.chatId,
              userId: input.userId,
              sandboxId: input.sandbox.id,
              host,
              port: input.port,
              entrypoint: input.entrypoint,
              ...(input.ttlMs !== undefined && { ttlMs: input.ttlMs }),
            });
            return {
              previewId: preview.id,
              url: `${apiBaseUrl}/api/v1/previews/${preview.id}/${input.entrypoint}`,
            };
          },
        },
      };
    },
  });

  const executor = new PlanExecutor({
    registry,
    sandboxProvider,
    stepRunner,
    selfHeal: new DefaultSelfHealingPolicy(),
    logger,
    livePreviewRegistry,
  });

  const orchestrator = new AgentOrchestrator({
    planner,
    validator,
    executor,
    logger,
    workspaceFactory,
    workspaceRegistry,
    async loadTask(id) {
      return tasks.findById(id as TaskId);
    },
    async saveTask(t: Task) {
      const events = t.pullEvents();
      await tasks.save(t);
      if (events.length > 0) {
        await eventBus.publish(events);
      }
    },
    async prestageWorkspace(t: Task, workspace) {
      // 1) Image-refinement: copy the previously generated image into the
      //    new workspace under `_prior/` so the planner can reference it
      //    via `referenceImagePath`.
      const ctx = t.context as {
        imageRefinement?: { priorImageFileId?: string; priorImageMime?: string };
        codeProject?: { priorTaskId?: string };
      } | null;
      const ref = ctx?.imageRefinement;
      if (ref?.priorImageFileId) {
        try {
          const file = await files.findById(ref.priorImageFileId as FileId);
          if (!file) {
            logger.warn(
              { taskId: t.id, fileId: ref.priorImageFileId },
              'priorImage fileId not found — skipping pre-stage',
            );
          } else {
            const obj = await storage.getObject(file.storageKey);
            const buf = await streamToBuffer(obj.body);
            const ext = mimeToExt(ref.priorImageMime ?? file.mime);
            const stagedRel = `_prior/image.${ext}`;
            await workspace.writeFile(
              stagedRel,
              new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
            );
            t.mergeContext({
              imageRefinement: {
                ...ref,
                priorImagePath: stagedRel,
              },
            });
            logger.info(
              { taskId: t.id, stagedRel, sizeBytes: buf.byteLength },
              'pre-staged prior image for refinement',
            );
          }
        } catch (err) {
          logger.warn(
            { taskId: t.id, err: String(err) },
            'failed to pre-stage prior image — refinement falls back to text-to-image merge',
          );
        }
      }

      // 2) Code-project follow-up: rehydrate the prior task's deliverables
      //    (source files) into the new workspace from S3. We deliberately
      //    skip `project.zip` and any `_prior/`-namespaced file. After
      //    rehydration the planner can plan `code.run` / `code.scaffold`
      //    against the same entrypoint without re-generating from scratch.
      const codeCtx = ctx?.codeProject;
      if (codeCtx?.priorTaskId) {
        try {
          const priorTask = await tasks.findById(codeCtx.priorTaskId as TaskId);
          if (!priorTask) {
            logger.warn(
              { taskId: t.id, priorTaskId: codeCtx.priorTaskId },
              'prior code-project task not found — follow-up runs without rehydration',
            );
          } else {
            let copied = 0;
            for (const d of priorTask.deliverables) {
              const rel = d.relPath;
              if (!rel || rel.startsWith('_prior/')) continue;
              if (rel.toLowerCase().endsWith('.zip')) continue;
              if (!d.fileId) continue;
              try {
                const file = await files.findById(d.fileId as FileId);
                if (!file) continue;
                const obj = await storage.getObject(file.storageKey);
                const buf = await streamToBuffer(obj.body);
                await workspace.writeFile(
                  rel,
                  new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
                );
                copied += 1;
              } catch (err) {
                logger.warn(
                  { taskId: t.id, rel, err: String(err) },
                  'failed to rehydrate prior code file',
                );
              }
            }
            logger.info(
              { taskId: t.id, priorTaskId: codeCtx.priorTaskId, copied },
              'rehydrated prior code project into workspace',
            );
          }
        } catch (err) {
          logger.warn(
            { taskId: t.id, err: String(err) },
            'failed to rehydrate prior code project — follow-up will fall back to fresh scaffold',
          );
        }
      }
    },
    async onTaskCompleted(t: Task, result: unknown, workspace) {
      if (!t.chatId) return;
      // Skip pre-staged input files (e.g. `_prior/image.png` for image
      // refinement) — these are tool inputs we copied in, not deliverables.
      let entries = (await workspace.listFiles()).filter(
        (e) => !e.isDir && !e.path.startsWith('_prior/') && e.path !== '_prior',
      );

      // Auto-zip code projects: if the agent emitted task.context.codeProject
      // and the workspace contains source files, build a `project.zip` so
      // the user has a one-click download. Re-list afterwards so the zip
      // becomes part of the deliverables list registered below.
      const cp = readCodeProject(t);
      if (cp) {
        const sourceEntries = entries.filter(
          (e) =>
            !e.path.toLowerCase().endsWith('.zip') &&
            e.path !== 'project.zip' &&
            !e.path.startsWith('_prior/'),
        );
        if (sourceEntries.length > 0) {
          try {
            await workspace.zip(
              sourceEntries.map((e) => e.path),
              'project.zip',
            );
            logger.info(
              { taskId: t.id, fileCount: sourceEntries.length, kind: cp.kind },
              'auto-built project.zip for code project',
            );
            entries = (await workspace.listFiles()).filter(
              (e) => !e.isDir && !e.path.startsWith('_prior/') && e.path !== '_prior',
            );
          } catch (err) {
            logger.warn(
              { taskId: t.id, err: String(err) },
              'failed to auto-build project.zip — continuing with raw deliverables',
            );
          }
        }
      }

      const deliverables: Array<{
        type: string;
        relPath: string;
        fileId: string;
        sizeBytes: number;
        mime: string;
        name: string;
      }> = [];

      for (const entry of entries) {
        try {
          const abs = workspace.resolve(entry.path);
          const buf = await fsReadFile(abs);
          const sha = createHash('sha256').update(buf).digest('hex');
          const mime = guessMime(entry.path);
          const fileId = newFileIdString();
          const storageKey = `tasks/${t.id}/outputs/${fileId}/${encodeURIComponent(entry.path)}`;
          await storage.putObject({
            key: storageKey,
            body: buf,
            mime,
            metadata: { taskId: t.id, owner: t.userId },
          });
          const file = DomainFile.restore(fileId as FileId, {
            ownerId: t.userId as UserId,
            name: entry.path,
            mime,
            sizeBytes: buf.byteLength,
            sha256: sha,
            storageKey,
            isPublic: false,
            createdAt: new Date(),
          });
          await files.save(file);
          await prisma.taskFile.create({
            data: { taskId: t.id, fileId, kind: 'output' },
          });

          deliverables.push({
            type: classifyDeliverableType(entry.path),
            relPath: entry.path,
            fileId,
            sizeBytes: buf.byteLength,
            mime,
            name: entry.path,
          });
        } catch (err) {
          logger.error(
            { taskId: t.id, path: entry.path, err: String(err) },
            'failed to register workspace file',
          );
        }
      }

      // Persist deliverables onto the task.
      t.setDeliverables(
        deliverables.map((d) => ({
          type: d.type,
          relPath: d.relPath,
          fileId: d.fileId,
          sizeBytes: d.sizeBytes,
        })),
      );
      await tasks.save(t);

      const parts: MessageContentPart[] = [];
      const primary = pickPrimaryDeliverable(deliverables);
      let summary: string | null = null;
      if (primary) {
        try {
          const buf = await fsReadFile(workspace.resolve(primary.relPath));
          summary = summarizeMarkdown(buf.toString('utf8'));
        } catch {
          summary = null;
        }
      }
      const finalText = buildFinalText({
        goal: t.goal,
        deliverables,
        warning: t.warningMessage,
        summary,
        result,
        task: t,
      });
      parts.push({ type: 'text', text: finalText });
      for (const d of deliverables) {
        if (d.mime.startsWith('image/')) {
          parts.push({ type: 'image', fileId: d.fileId as FileId, mime: d.mime });
        } else {
          parts.push({
            type: 'file',
            fileId: d.fileId as FileId,
            name: d.name,
            mime: d.mime,
            sizeBytes: d.sizeBytes,
          });
        }
      }

      const msg = Message.create({
        chatId: t.chatId as ChatId,
        role: 'assistant',
        content: MessageContent.fromParts(parts),
        taskId: t.id as TaskId,
      });
      await messages.save(msg);
    },
    async onTaskFailed(t: Task, errorMessage: string) {
      if (!t.chatId) return;
      const text = [
        `I couldn't complete this task fully.`,
        '',
        `Goal: ${t.goal}`,
        `Reason: ${redactSecrets(errorMessage)}`,
        '',
        'You can retry the request — often the next attempt succeeds with a fresh plan.',
      ].join('\n');
      const msg = Message.create({
        chatId: t.chatId as ChatId,
        role: 'assistant',
        content: MessageContent.fromText(text),
        taskId: t.id as TaskId,
      });
      await messages.save(msg);
    },
  });

  const queueRedis = getQueueRedis(config.REDIS_URL, config.REDIS_QUEUE_DB);
  const worker = createWorker<AgentTaskJobData>(
    QUEUE_NAMES.agentTasks,
    queueRedis,
    async (job) => {
      logger.info({ taskId: job.data.taskId }, 'task picked up');
      await orchestrator.runTask(job.data.taskId);
    },
    { concurrency: 4 },
  );

  worker.on('completed', (job) => logger.info({ taskId: job.data.taskId }, 'task done'));
  worker.on('failed', (job, err) =>
    logger.error({ taskId: job?.data.taskId, err: String(err) }, 'task failed'),
  );

  // Idle-reaper for LivePreview-attached sandboxes. Runs every 60s,
  // drains expired entries from the registry, and destroys the
  // underlying sandbox containers so we don't leak resources.
  const REAPER_INTERVAL_MS = 60_000;
  const reaper = setInterval(() => {
    void (async () => {
      try {
        const expired = await livePreviewRegistry.reapExpired();
        for (const p of expired) {
          try {
            await sandboxProvider.destroySandbox(p.sandboxId);
            logger.info(
              { previewId: p.id, sandboxId: p.sandboxId, taskId: p.taskId },
              'reaped expired live preview',
            );
          } catch (err) {
            logger.warn(
              { previewId: p.id, sandboxId: p.sandboxId, err: String(err) },
              'failed to destroy expired preview sandbox (will retry next cycle)',
            );
          }
        }
      } catch (err) {
        logger.warn({ err: String(err) }, 'preview reaper iteration failed');
      }
    })();
  }, REAPER_INTERVAL_MS);
  reaper.unref();

  logger.info('Horizon agent worker started');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down agent worker');
    clearInterval(reaper);
    await worker.close();
    await disconnectPrisma().catch(() => {});
    await disconnectAllRedis().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

function extractReplyText(result: unknown, task: Task): string {
  if (result && typeof result === 'object' && 'text' in result) {
    const t = (result as { text: unknown }).text;
    if (typeof t === 'string' && t.length > 0) return t;
  }
  if (typeof result === 'string' && result.length > 0) return result;
  const lastStep = task.plan.steps[task.plan.steps.length - 1];
  const out = lastStep?.props.output;
  if (out && typeof out === 'object' && 'text' in out) {
    const t = (out as { text: unknown }).text;
    if (typeof t === 'string' && t.length > 0) return t;
  }
  return 'Done.';
}

function buildFinalText(args: {
  goal: string;
  deliverables: Array<{ relPath: string; type: string }>;
  warning: string | null;
  summary: string | null;
  result: unknown;
  task: Task;
}): string {
  // Chat-mode-shaped result handled by `reply.text` plans.
  if (args.deliverables.length === 0) {
    return extractReplyText(args.result, args.task);
  }
  // Code project: keep the message short; the UI replaces the file list
  // with a CodeProjectCard that already shows files / preview / download,
  // so we don't repeat them in the chat text. We branch on intent so
  // follow-ups ("run it" / "edit" / "open it") get a distinct headline.
  const code = readCodeProject(args.task);
  if (code) {
    const sourceFiles = args.deliverables.filter((d) => !d.relPath.toLowerCase().endsWith('.zip'));
    const intent = inferCodeIntent(args.task);
    const lines: string[] = [];
    const isWebApp = code.kind === 'web';
    const hasLivePreview = !!code.preview?.url;
    const fileCount = sourceFiles.length;
    const filesNoun = `${fileCount} file${fileCount === 1 ? '' : 's'}`;

    if (
      isWebApp &&
      hasLivePreview &&
      (intent === 'scaffold' || intent === 'preview' || intent === 'run')
    ) {
      lines.push(
        `**App ready.** [Open in new tab](${code.preview!.url}) — ${filesNoun}. Click **Open App** in the card to use it.`,
      );
    } else if (isWebApp && hasLivePreview && intent === 'edit') {
      const editNote = code.lastEditInstruction
        ? `_${truncate(code.lastEditInstruction, 140)}_`
        : 'project updated';
      lines.push(`**Updated.** [Open in new tab](${code.preview!.url}) — ${editNote}.`);
    } else if (intent === 'run') {
      const exec = code.executionOutput;
      const exitNote =
        exec && typeof exec.exitCode === 'number'
          ? exec.exitCode === 0
            ? '(exit 0)'
            : `(exit ${exec.exitCode})`
          : '';
      lines.push(`**Executed \`${code.entrypoint}\`** ${exitNote}. ${filesNoun}.`.trim());
    } else if (intent === 'preview' && hasLivePreview) {
      const minutes = code.preview!.expiresAt
        ? Math.max(
            1,
            Math.round((new Date(code.preview!.expiresAt!).getTime() - Date.now()) / 60_000),
          )
        : 30;
      lines.push(`**Preview live**: ${code.preview!.url} (expires in ${minutes} min).`);
    } else if (intent === 'edit') {
      const editNote = code.lastEditInstruction
        ? `Updated based on: _${truncate(code.lastEditInstruction, 140)}_.`
        : 'Project updated.';
      lines.push(`**Project ready.** ${filesNoun}. ${editNote}`);
    } else {
      lines.push(`**Project ready.** ${filesNoun} generated.`);
    }
    if (args.warning) {
      lines.push('');
      lines.push(`> ⚠️ Note: ${args.warning}`);
    }
    return lines.join('\n');
  }
  const lines: string[] = [];
  lines.push('**Task completed.**');
  lines.push('');
  lines.push('**Generated files:**');
  for (const d of args.deliverables) lines.push(`- ${d.relPath}`);
  if (args.summary) {
    lines.push('');
    lines.push('**Summary:**');
    lines.push(args.summary);
  }
  if (args.warning) {
    lines.push('');
    lines.push(`> ⚠️ Note: ${args.warning}`);
  }
  return lines.join('\n');
}

/** Pick the most "report-like" file as the source of the user-facing summary. */
function pickPrimaryDeliverable<T extends { relPath: string; mime: string }>(
  deliverables: ReadonlyArray<T>,
): T | null {
  const md = deliverables.find((d) => /\.(md|markdown)$/i.test(d.relPath));
  if (md) return md;
  const txt = deliverables.find((d) => d.mime.startsWith('text/'));
  return txt ?? null;
}

/**
 * Build a short user-facing summary from a markdown document.
 * Strategy: take the first non-title paragraph, fall back to first 600 chars.
 */
function summarizeMarkdown(md: string): string | null {
  if (!md) return null;
  const lines = md.split(/\r?\n/);
  const paragraphs: string[] = [];
  let buf: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0) {
      if (buf.length > 0) {
        paragraphs.push(buf.join(' '));
        buf = [];
      }
      continue;
    }
    if (line.startsWith('#')) {
      if (buf.length > 0) {
        paragraphs.push(buf.join(' '));
        buf = [];
      }
      continue;
    }
    if (line.startsWith('>') || line.startsWith('-') || line.startsWith('*')) continue;
    buf.push(line);
  }
  if (buf.length > 0) paragraphs.push(buf.join(' '));
  const first = paragraphs.find((p) => p.length > 80) ?? paragraphs[0];
  if (!first) return null;
  return first.length > 600 ? `${first.slice(0, 600).trimEnd()}…` : first;
}

function classifyDeliverableType(path: string): string {
  const ext = extname(path).toLowerCase().replace(/^\./, '');
  if (['pdf'].includes(ext)) return 'report';
  if (['md', 'markdown'].includes(ext)) return 'markdown';
  if (['docx'].includes(ext)) return 'document';
  if (['xlsx', 'csv'].includes(ext)) return 'spreadsheet';
  if (['pptx'].includes(ext)) return 'presentation';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'm4a'].includes(ext)) return 'audio';
  if (['mp4', 'mov', 'webm'].includes(ext)) return 'video';
  if (['zip', 'tar', 'gz'].includes(ext)) return 'archive';
  if (['json', 'yaml', 'yml'].includes(ext)) return 'data';
  if (['py', 'ts', 'js', 'rs', 'go', 'java', 'sh'].includes(ext)) return 'code';
  return 'file';
}

function guessMime(path: string): string {
  const ext = extname(path).toLowerCase().replace(/^\./, '');
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'md':
    case 'markdown':
      return 'text/markdown';
    case 'txt':
    case 'log':
      return 'text/plain';
    case 'json':
      return 'application/json';
    case 'csv':
      return 'text/csv';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'zip':
      return 'application/zip';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'mp4':
      return 'video/mp4';
    default:
      return 'application/octet-stream';
  }
}

function newFileIdString(): string {
  // Compact unique id — file ids in this codebase are nanoIds prefixed with "file_".
  return `file_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks);
}

function mimeToExt(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  return 'png';
}

interface CodeProjectMeta {
  readonly kind: string;
  readonly entrypoint: string;
  readonly executionOutput?: { exitCode?: number; stderr?: string };
  readonly preview?: {
    previewId: string;
    url: string;
    port: number;
    expiresAt?: string;
  };
  readonly lastEditInstruction?: string;
  readonly priorTaskId?: string;
}

function readCodeProject(task: Task): CodeProjectMeta | null {
  const ctx = task.context as { codeProject?: unknown } | null;
  const cp = ctx?.codeProject;
  if (!cp || typeof cp !== 'object') return null;
  const r = cp as Record<string, unknown>;
  if (typeof r.kind !== 'string' || typeof r.entrypoint !== 'string') return null;
  const meta: CodeProjectMeta = {
    kind: r.kind,
    entrypoint: r.entrypoint,
  };
  if (r.executionOutput && typeof r.executionOutput === 'object') {
    const e = r.executionOutput as Record<string, unknown>;
    (meta as { executionOutput?: { exitCode?: number; stderr?: string } }).executionOutput = {
      ...(typeof e.exitCode === 'number' && { exitCode: e.exitCode }),
      ...(typeof e.stderr === 'string' && { stderr: e.stderr }),
    };
  }
  if (r.preview && typeof r.preview === 'object') {
    const p = r.preview as Record<string, unknown>;
    if (
      typeof p.previewId === 'string' &&
      typeof p.url === 'string' &&
      typeof p.port === 'number'
    ) {
      (meta as { preview?: CodeProjectMeta['preview'] }).preview = {
        previewId: p.previewId,
        url: p.url,
        port: p.port,
        ...(typeof p.expiresAt === 'string' && { expiresAt: p.expiresAt }),
      };
    }
  }
  if (typeof r.lastEditInstruction === 'string') {
    (meta as { lastEditInstruction?: string }).lastEditInstruction = r.lastEditInstruction;
  }
  if (typeof r.priorTaskId === 'string') {
    (meta as { priorTaskId?: string }).priorTaskId = r.priorTaskId;
  }
  return meta;
}

type CodeIntent = 'run' | 'edit' | 'preview' | 'scaffold';

/**
 * Re-derive the intent the planner classified at planning-time, based on
 * which tools the executed plan actually used. Robust against context
 * loss because we read the plan, not external state.
 *
 * Precedence (most specific first):
 * - scaffold + (anything) + prior code project → "edit"   (user edited an existing project)
 * - scaffold + (anything) + no prior          → "scaffold" (fresh project, possibly with auto-preview)
 * - preview only                              → "preview" (pure "open it" follow-up)
 * - run only                                  → "run"     (re-execute python/node)
 */
function inferCodeIntent(task: Task): CodeIntent {
  const steps = task.plan.steps;
  const toolIds = steps
    .map((s) => s.props.toolCall?.toolId)
    .filter((x): x is string => typeof x === 'string');
  const scaffold = toolIds.includes('code.scaffold');
  const preview = toolIds.includes('preview.web.start');
  const run = toolIds.includes('code.run');
  if (scaffold && hasPriorCodeProject(task)) return 'edit';
  if (scaffold) return 'scaffold';
  if (preview) return 'preview';
  if (run) return 'run';
  return 'scaffold';
}

function hasPriorCodeProject(task: Task): boolean {
  const ctx = task.context as { codeProject?: unknown } | null;
  const cp = ctx?.codeProject as Record<string, unknown> | undefined;
  return Boolean(cp && typeof cp.priorTaskId === 'string');
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return `${s.slice(0, n).trimEnd()}…`;
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Worker fatal error:', err);
  process.exit(1);
});
