'use client';

import { api } from '@/lib/api';
import type { TaskDto } from '@horizon/shared-types';
import { useEffect, useState } from 'react';
import { CodeProjectCard } from '../code/CodeProjectCard';
import { readCodeProject } from '../code/types';
import { AgentStatusPanel } from './AgentStatusPanel';
import { TaskTimeline } from './TaskTimeline';
import { ToolLogViewer } from './ToolLogViewer';

export function TaskPanel({ task }: { task: TaskDto }) {
  const deliverables = task.deliverables ?? [];
  const codeProject = readCodeProject(task);
  return (
    <div className="p-3 grid gap-4">
      <div>
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Current Task</div>
        <div className="text-sm font-medium line-clamp-2">{task.goal}</div>
        <div className="mt-1">
          <AgentStatusPanel task={task} />
        </div>
      </div>

      {task.warningMessage && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          <span className="font-medium">Note:</span> {task.warningMessage}
        </div>
      )}

      {codeProject && deliverables.length > 0 && (
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Project</div>
          <CodeProjectCard task={task} meta={codeProject} />
        </div>
      )}

      {!codeProject && deliverables.length > 0 && (
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">
            Deliverables
          </div>
          <div className="space-y-2">
            {deliverables.map((d) => (
              <DeliverableCard key={`${d.relPath}-${d.fileId ?? ''}`} deliverable={d} />
            ))}
          </div>
        </div>
      )}

      {task.workspaceDir && (
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">
            Workspace
          </div>
          <div className="rounded-md border bg-background/50 px-2 py-1.5 font-mono text-[11px] text-muted-foreground truncate">
            {task.workspaceDir}
          </div>
        </div>
      )}

      <div>
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Plan</div>
        <TaskTimeline task={task} />
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Live logs</div>
        <ToolLogViewer taskId={task.id} />
      </div>
    </div>
  );
}

function DeliverableCard({
  deliverable,
}: {
  deliverable: TaskDto['deliverables'][number];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const ext = extOf(deliverable.relPath);
  const isImage = isImageExt(ext);

  useEffect(() => {
    let cancelled = false;
    if (!isImage || !deliverable.fileId) return;
    (async () => {
      try {
        const file = await api.getFile(deliverable.fileId!, true);
        const url = (file as unknown as { downloadUrl?: string }).downloadUrl ?? null;
        if (!cancelled) setPreviewUrl(url);
      } catch {
        // Silent — fall back to icon-only card.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isImage, deliverable.fileId]);

  async function download() {
    if (!deliverable.fileId) return;
    setBusy(true);
    setError(null);
    try {
      const file = await api.getFile(deliverable.fileId, true);
      const url = (file as unknown as { downloadUrl?: string }).downloadUrl;
      if (!url) throw new Error('No download URL returned');
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (isImage) {
    return (
      <div className="overflow-hidden rounded-lg border bg-background/60">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          // biome-ignore lint/a11y/useKeyWithClickEvents: image click-to-open mirrors the download link
          <img
            src={previewUrl}
            alt={deliverable.relPath}
            onClick={download}
            className="block w-full max-h-72 object-contain bg-muted/40 cursor-zoom-in"
          />
        ) : (
          <div className="flex h-32 items-center justify-center bg-muted/40 text-xs text-muted-foreground">
            loading preview…
          </div>
        )}
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{deliverable.relPath}</div>
            <div className="text-[11px] text-muted-foreground">
              {deliverable.type}
              {deliverable.sizeBytes != null && ` · ${formatBytes(deliverable.sizeBytes)}`}
            </div>
            {error && <div className="text-[11px] text-red-500 mt-0.5">{error}</div>}
          </div>
          {deliverable.fileId && (
            <button
              type="button"
              onClick={download}
              disabled={busy}
              className="rounded-md border px-2 py-1 text-[11px] hover:bg-accent disabled:opacity-50"
            >
              {busy ? '…' : 'Open'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border bg-background/60 px-2 py-1.5">
      <div className="grid size-10 place-items-center rounded-md bg-primary/10 text-primary text-[10px] font-mono uppercase shrink-0">
        {ext}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{deliverable.relPath}</div>
        <div className="text-[11px] text-muted-foreground">
          {deliverable.type}
          {deliverable.sizeBytes != null && ` · ${formatBytes(deliverable.sizeBytes)}`}
        </div>
        {error && <div className="text-[11px] text-red-500 mt-0.5">{error}</div>}
      </div>
      {deliverable.fileId && (
        <button
          type="button"
          onClick={download}
          disabled={busy}
          className="rounded-md border px-2 py-1 text-[11px] hover:bg-accent disabled:opacity-50"
        >
          {busy ? '…' : 'Open'}
        </button>
      )}
    </div>
  );
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg']);
function isImageExt(ext: string): boolean {
  return IMAGE_EXTS.has(ext.toLowerCase());
}

function extOf(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot >= 0 ? path.slice(dot + 1).slice(0, 4) : 'FILE';
}
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
