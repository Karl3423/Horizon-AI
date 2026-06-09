'use client';

import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { MessageDto, TaskDto } from '@horizon/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CodeProjectCard } from '../code/CodeProjectCard';
import {
  inferCodeProjectFromMessage,
  readCodeProject,
  synthesizeTaskFromMessage,
} from '../code/types';
import { Markdown } from './Markdown';

type Part = MessageDto['content'][number];

export function MessageBubble({ message, streaming }: { message: MessageDto; streaming?: string }) {
  const isUser = message.role === 'user';
  const text =
    streaming ??
    message.content
      .filter(isTextPart)
      .map((p) => p.text)
      .join('') ??
    '';
  const fileParts = message.content.filter(isFilePart);
  const imageParts = message.content.filter(isImagePart);

  // If this message originated from a task with a codeProject context,
  // fetch the task once and render the rich CodeProjectCard inline
  // (skipping the redundant per-file attachment grid). We always refetch
  // on mount because the worker writes `task.context.codeProject` very
  // close to the moment the message becomes visible, and a stale cache
  // would otherwise hide the rich card behind a plain file list.
  const taskQuery = useQuery({
    queryKey: ['tasks', message.taskId],
    queryFn: () => api.getTask(message.taskId!),
    enabled: !isUser && !!message.taskId && !streaming,
    staleTime: 5_000,
    refetchOnMount: 'always',
    retry: 1,
  });
  const task = taskQuery.data as TaskDto | undefined;
  // Prefer real context from the fetched task; fall back to a heuristic
  // inferred from the message's attached files. This lets us render the
  // rich CodeProjectCard even if the task fetch is pending, fails, or
  // returns without `context.codeProject` (older messages).
  const codeProjectFromTask = readCodeProject(task ?? null);
  const codeProject = codeProjectFromTask ?? (isUser ? null : inferCodeProjectFromMessage(message));
  const cardTask = task ?? (codeProject ? synthesizeTaskFromMessage(message) : undefined);

  return (
    <div className={cn('flex gap-3 py-3', isUser && 'flex-row-reverse')}>
      <div
        className={cn(
          'size-7 rounded-full grid place-items-center text-xs font-semibold shrink-0',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-accent text-accent-foreground',
        )}
      >
        {isUser ? 'U' : 'AI'}
      </div>
      <div
        className={cn(
          'max-w-[80ch] rounded-2xl px-4 py-2 text-sm space-y-3',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted',
        )}
      >
        {text && (
          <div>
            <Markdown>{text}</Markdown>
            {streaming && (
              <span className="inline-block w-2 h-4 align-middle animate-pulse bg-current ml-0.5" />
            )}
          </div>
        )}
        {codeProject && cardTask ? (
          <div className="not-prose">
            <CodeProjectCard task={cardTask} meta={codeProject} />
          </div>
        ) : (
          <>
            {imageParts.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {imageParts.map((p) => (
                  <ImageAttachment key={`img-${p.fileId}`} fileId={p.fileId} mime={p.mime} />
                ))}
              </div>
            )}
            {fileParts.length > 0 && (
              <div className="space-y-2">
                {fileParts.map((p) => (
                  <FileAttachment
                    key={`file-${p.fileId}`}
                    fileId={p.fileId}
                    name={p.name}
                    mime={p.mime}
                    sizeBytes={p.sizeBytes}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function isTextPart(p: Part): p is Extract<Part, { type: 'text' }> {
  return p.type === 'text';
}
function isFilePart(p: Part): p is Extract<Part, { type: 'file' }> {
  return p.type === 'file';
}
function isImagePart(p: Part): p is Extract<Part, { type: 'image' }> {
  return p.type === 'image';
}

function FileAttachment({
  fileId,
  name,
  mime,
  sizeBytes,
}: {
  fileId: string;
  name: string;
  mime: string;
  sizeBytes: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const file = await api.getFile(fileId, true);
      const url =
        (file as unknown as { downloadUrl?: string; url?: string }).downloadUrl ??
        (file as unknown as { url?: string }).url;
      if (!url) throw new Error('No download URL returned');
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border bg-background/60 px-3 py-2">
      <div className="grid size-9 place-items-center rounded-md bg-primary/10 text-primary text-xs font-mono uppercase">
        {extOf(name)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{name}</div>
        <div className="text-xs text-muted-foreground">
          {mime} · {formatBytes(sizeBytes)}
        </div>
        {error && <div className="text-xs text-red-500 mt-1">{error}</div>}
      </div>
      <button
        type="button"
        onClick={download}
        disabled={busy}
        className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50"
      >
        {busy ? '…' : 'Download'}
      </button>
    </div>
  );
}

function ImageAttachment({ fileId, mime }: { fileId: string; mime: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function load() {
    if (url || busy) return;
    setBusy(true);
    try {
      const file = await api.getFile(fileId, true);
      const u =
        (file as unknown as { downloadUrl?: string; url?: string }).downloadUrl ??
        (file as unknown as { url?: string }).url;
      if (u) setUrl(u);
    } finally {
      setBusy(false);
    }
  }
  // Trigger load on first render.
  if (!url && !busy) void load();

  return (
    <div className="overflow-hidden rounded-lg border bg-background/40">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-auto w-full object-contain" />
      ) : (
        <div className="grid aspect-video place-items-center text-xs text-muted-foreground">
          {mime}
        </div>
      )}
    </div>
  );
}

function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).slice(0, 4) : 'FILE';
}
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
