import type { MessageDto, TaskDto } from '@horizon/shared-types';

export type CodeProjectKind = 'python' | 'node' | 'web' | 'shell';

export interface CodeProjectExecution {
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly durationMs?: number;
  readonly language?: string;
}

export interface CodeProjectPreview {
  readonly previewId: string;
  readonly url: string;
  readonly port: number;
  readonly expiresAt?: string;
}

export interface CodeProjectMeta {
  readonly kind: CodeProjectKind;
  readonly entrypoint: string;
  readonly executionOutput?: CodeProjectExecution;
  readonly files?: ReadonlyArray<string>;
  readonly preview?: CodeProjectPreview;
  readonly priorTaskId?: string;
  readonly lastEditInstruction?: string;
}

/**
 * Reads `task.context.codeProject` from a TaskDto and returns it in a
 * typed shape, or null when the task is not a code project.
 */
export function readCodeProject(task: TaskDto | null | undefined): CodeProjectMeta | null {
  if (!task) return null;
  const ctx = task.context as { codeProject?: unknown } | null | undefined;
  const cp = ctx?.codeProject;
  if (!cp || typeof cp !== 'object') return null;
  const r = cp as Record<string, unknown>;
  if (typeof r.kind !== 'string' || typeof r.entrypoint !== 'string') return null;
  const kind = r.kind as CodeProjectKind;
  const exec =
    r.executionOutput && typeof r.executionOutput === 'object'
      ? (r.executionOutput as CodeProjectExecution)
      : undefined;
  const files = Array.isArray(r.files) ? (r.files as string[]) : undefined;
  let preview: CodeProjectPreview | undefined;
  if (r.preview && typeof r.preview === 'object') {
    const p = r.preview as Record<string, unknown>;
    if (
      typeof p.previewId === 'string' &&
      typeof p.url === 'string' &&
      typeof p.port === 'number'
    ) {
      preview = {
        previewId: p.previewId,
        url: p.url,
        port: p.port,
        ...(typeof p.expiresAt === 'string' && { expiresAt: p.expiresAt }),
      };
    }
  }
  return {
    kind,
    entrypoint: r.entrypoint,
    ...(exec && { executionOutput: exec }),
    ...(files && { files }),
    ...(preview && { preview }),
    ...(typeof r.priorTaskId === 'string' && { priorTaskId: r.priorTaskId }),
    ...(typeof r.lastEditInstruction === 'string' && {
      lastEditInstruction: r.lastEditInstruction,
    }),
  };
}

export interface CodeProjectDeliverable {
  readonly relPath: string;
  readonly fileId: string | undefined;
  readonly sizeBytes: number | undefined;
}

/**
 * Project source files = deliverables minus the auto-built `project.zip`
 * (and any other top-level archive). Used by the file list and viewers.
 */
export function pickProjectFiles(deliverables: ReadonlyArray<TaskDto['deliverables'][number]>): {
  sources: ReadonlyArray<CodeProjectDeliverable>;
  archive: CodeProjectDeliverable | null;
} {
  const sources: CodeProjectDeliverable[] = [];
  let archive: CodeProjectDeliverable | null = null;
  for (const d of deliverables) {
    const entry: CodeProjectDeliverable = {
      relPath: d.relPath,
      fileId: d.fileId,
      sizeBytes: d.sizeBytes,
    };
    if (/\.zip$/i.test(d.relPath)) {
      if (!archive || d.relPath === 'project.zip') archive = entry;
      continue;
    }
    sources.push(entry);
  }
  return { sources, archive };
}

const KIND_LABELS: Record<CodeProjectKind, string> = {
  python: 'Python',
  node: 'Node.js',
  web: 'Web',
  shell: 'Shell',
};

export function kindLabel(kind: CodeProjectKind): string {
  return KIND_LABELS[kind] ?? kind;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

type MessageFilePart = Extract<MessageDto['content'][number], { type: 'file' }>;

/**
 * Heuristic fallback: when `task.context.codeProject` is unavailable
 * (e.g. older messages, slow task fetch, or the worker did not set
 * the context for some reason), we still want to render the rich
 * `CodeProjectCard` if the message looks like a code project — i.e.
 * the assistant attached a `project.zip` plus at least one source
 * file with a recognizable extension. We infer `kind` and
 * `entrypoint` from the file list using the same conventions the
 * `CodingAgent` follows.
 */
export function inferCodeProjectFromMessage(message: MessageDto): CodeProjectMeta | null {
  const files = message.content.filter((p) => p.type === 'file') as MessageFilePart[];
  if (files.length === 0) return null;
  const hasArchive = files.some((f) => /\.zip$/i.test(f.name));
  if (!hasArchive) return null;
  const sources = files.filter((f) => !/\.zip$/i.test(f.name));
  if (sources.length === 0) return null;

  const has = (rx: RegExp) => sources.find((f) => rx.test(f.name));
  if (has(/\.py$/i)) {
    const ep = has(/^main\.py$/i) ?? has(/\.py$/i)!;
    return { kind: 'python', entrypoint: ep.name };
  }
  if (has(/\.html?$/i)) {
    const ep = has(/^index\.html?$/i) ?? has(/\.html?$/i)!;
    return { kind: 'web', entrypoint: ep.name };
  }
  if (has(/\.(m?js|cjs|ts)$/i)) {
    const ep = has(/^(main|index)\.(m?js|cjs|ts)$/i) ?? has(/\.(m?js|cjs|ts)$/i)!;
    return { kind: 'node', entrypoint: ep.name };
  }
  return null;
}

/**
 * Synthesize a minimal TaskDto from a message's file parts so the
 * CodeProjectCard can render its file list even before the real
 * task fetch completes (or if it fails). The synthetic DTO carries
 * only the fields the card actually reads (`id`, `deliverables`),
 * other fields are filled with safe defaults.
 */
export function synthesizeTaskFromMessage(message: MessageDto): TaskDto {
  const files = message.content.filter((p) => p.type === 'file') as MessageFilePart[];
  const deliverables: TaskDto['deliverables'] = files.map((f) => ({
    type: /\.zip$/i.test(f.name) ? 'archive' : 'code',
    relPath: f.name,
    fileId: f.fileId,
    sizeBytes: f.sizeBytes,
  }));
  return {
    id: (message.taskId ?? `synthetic-${message.id}`) as TaskDto['id'],
    userId: '' as TaskDto['userId'],
    chatId: message.chatId,
    goal: '',
    mode: 'task',
    workspaceDir: null,
    deliverables,
    status: 'completed',
    plan: null,
    result: null,
    errorMessage: null,
    warningMessage: null,
    context: null,
    createdAt: message.createdAt,
    startedAt: null,
    completedAt: null,
  };
}
