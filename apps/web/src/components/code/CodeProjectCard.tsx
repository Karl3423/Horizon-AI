'use client';

import { useMemo, useState } from 'react';
import {
  Code2,
  Play,
  FileSearch,
  Download,
  Package,
  FileCode,
  Copy,
  Check,
  CheckCircle2,
  ExternalLink,
  Pencil,
} from 'lucide-react';
import type { TaskDto } from '@horizon/shared-types';
import { api } from '@/lib/api';
import {
  pickProjectFiles,
  kindLabel,
  formatBytes,
  type CodeProjectMeta,
  type CodeProjectKind,
} from './types';
import { ExecutionOutputBlock } from './ExecutionOutputBlock';
import { CodeViewerModal } from './CodeViewerModal';
import { CodePreviewModal } from './CodePreviewModal';

export function CodeProjectCard({
  task,
  meta,
}: {
  task: TaskDto;
  meta: CodeProjectMeta;
}) {
  const { sources, archive } = useMemo(
    () => pickProjectFiles(task.deliverables ?? []),
    [task.deliverables],
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerInitial, setViewerInitial] = useState<string | undefined>(undefined);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const livePreview = meta.preview ?? null;
  const previewMinutesLeft = useMemo(() => {
    if (!livePreview?.expiresAt) return null;
    const ms = new Date(livePreview.expiresAt).getTime() - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return 0;
    return Math.max(1, Math.round(ms / 60_000));
  }, [livePreview?.expiresAt]);

  async function copyPreviewUrl() {
    if (!livePreview?.url) return;
    try {
      await navigator.clipboard.writeText(livePreview.url);
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 1500);
    } catch {
      /* ignore */
    }
  }

  async function downloadArchive() {
    if (!archive?.fileId) return;
    setDownloadBusy(true);
    setError(null);
    try {
      const meta = await api.getFile(archive.fileId, true);
      const url = (meta as unknown as { downloadUrl?: string }).downloadUrl;
      if (!url) throw new Error('no download URL');
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDownloadBusy(false);
    }
  }

  const canSrcdocPreview =
    meta.kind === 'web' && sources.some((f) => /\.html?$/i.test(f.relPath));
  const canPreview = Boolean(livePreview?.url) || canSrcdocPreview;
  const entrypoint = meta.entrypoint;
  // Web app with a live preview = treat as a running application, not a code
  // project. The header, primary button and hint text all change to reflect
  // that the user can immediately use the result.
  const isLiveApp = meta.kind === 'web' && Boolean(livePreview?.url);
  const appTitle = useMemo(
    () => (isLiveApp ? deriveAppTitle(task.goal, meta.kind) : null),
    [isLiveApp, task.goal, meta.kind],
  );
  const liveTooltip = livePreview
    ? `${livePreview.url}${
        previewMinutesLeft !== null
          ? previewMinutesLeft > 0
            ? ` · expires in ${previewMinutesLeft} min`
            : ' · expired'
          : ''
      }`
    : undefined;

  function openLiveApp() {
    if (livePreview?.url) {
      window.open(livePreview.url, '_blank', 'noopener');
    } else {
      setPreviewOpen(true);
    }
  }

  return (
    <div className="rounded-lg border bg-background/60 overflow-hidden">
      <header className="flex items-center gap-3 border-b px-3 py-2.5 bg-muted/30">
        <div
          className={
            isLiveApp
              ? 'grid size-9 place-items-center rounded-md bg-emerald-500/10 text-emerald-600 shrink-0'
              : 'grid size-9 place-items-center rounded-md bg-primary/10 text-primary shrink-0'
          }
        >
          {isLiveApp ? (
            <CheckCircle2 className="size-5" aria-label="App ready" />
          ) : (
            <KindIcon kind={meta.kind} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold truncate">
              {isLiveApp ? `${appTitle} created` : `${kindLabel(meta.kind)} project`}
            </span>
            {isLiveApp && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-emerald-600"
                title={liveTooltip}
              >
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                live
              </span>
            )}
            {!isLiveApp && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                {entrypoint}
              </span>
            )}
          </div>
          <div className="text-[11px] text-muted-foreground truncate">
            {sources.length} file{sources.length === 1 ? '' : 's'}
            {archive && ` · archive ${archive.sizeBytes ? formatBytes(archive.sizeBytes) : ''}`}
            {isLiveApp && (
              <>
                {' · '}
                <span className="font-mono">{entrypoint}</span>
              </>
            )}
          </div>
        </div>
        {isLiveApp && (
          <button
            type="button"
            onClick={copyPreviewUrl}
            className="hidden sm:inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground hover:bg-accent shrink-0"
            aria-label="Copy preview URL"
            title={liveTooltip}
          >
            {urlCopied ? <Check className="size-3" /> : <Copy className="size-3" />}
            {urlCopied ? 'copied' : 'copy URL'}
          </button>
        )}
      </header>

      <div className="px-3 py-2">
        <ul className="grid gap-1">
          {sources.map((f) => (
            <li key={f.relPath}>
              <button
                type="button"
                onClick={() => {
                  setViewerInitial(f.relPath);
                  setViewerOpen(true);
                }}
                className="w-full flex items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-accent"
                title={f.relPath}
              >
                <FileCode className="size-3.5 text-muted-foreground shrink-0" />
                <span className="font-mono truncate flex-1">{f.relPath}</span>
                {f.sizeBytes !== undefined && (
                  <span className="text-[10px] text-muted-foreground tabular-nums">
                    {formatBytes(f.sizeBytes)}
                  </span>
                )}
              </button>
            </li>
          ))}
          {sources.length === 0 && (
            <li className="text-xs text-muted-foreground italic px-2 py-2">
              (no source files registered yet)
            </li>
          )}
        </ul>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-3 py-2">
        {isLiveApp ? (
          <>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Play className="size-3.5" />
              Open App
            </button>
            <button
              type="button"
              onClick={openLiveApp}
              className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs hover:bg-accent"
              title="Open in a new browser tab"
            >
              <ExternalLink className="size-3.5" />
              New tab
            </button>
          </>
        ) : canPreview ? (
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Play className="size-3.5" />
            Preview
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setViewerInitial(undefined);
            setViewerOpen(true);
          }}
          disabled={sources.length === 0}
          className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
        >
          <FileSearch className="size-3.5" />
          View Code
        </button>
        {archive?.fileId && (
          <button
            type="button"
            onClick={downloadArchive}
            disabled={downloadBusy}
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs hover:bg-accent disabled:opacity-50"
          >
            <Download className="size-3.5" />
            {downloadBusy ? 'Downloading…' : 'Download ZIP'}
          </button>
        )}
        {!archive && (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-dashed px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <Package className="size-3.5" />
            ZIP not built yet
          </span>
        )}
        {error && <span className="text-[11px] text-red-500 ml-2">{error}</span>}
      </div>

      {isLiveApp && (
        <div className="border-t px-3 py-2 bg-background/40">
          <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
            <Pencil className="size-3.5 mt-0.5 shrink-0 text-muted-foreground/70" />
            <span>
              Type your edit in the chat below — e.g.{' '}
              <span className="font-mono text-foreground/80">add multiplication</span>
              ,{' '}
              <span className="font-mono text-foreground/80">make buttons blue</span>
              ,{' '}
              <span className="font-mono text-foreground/80">add a history panel</span>
              .
            </span>
          </div>
        </div>
      )}

      {meta.executionOutput && (
        <div className="border-t px-3 py-2">
          <ExecutionOutputBlock exec={meta.executionOutput} />
        </div>
      )}

      {viewerOpen && (
        <CodeViewerModal
          files={sources}
          {...(viewerInitial && { initialPath: viewerInitial })}
          onClose={() => setViewerOpen(false)}
        />
      )}
      {previewOpen && canPreview && (
        <CodePreviewModal
          files={sources}
          entrypoint={entrypoint}
          preview={livePreview}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
}

function KindIcon({ kind }: { kind: CodeProjectKind }) {
  return <Code2 className="size-5" aria-label={kindLabel(kind)} />;
}

/**
 * Pull a short, app-name-shaped title out of the user's original goal.
 * Strips common imperatives ("build me a / baue mir einen") so the
 * remaining noun phrase reads naturally as a card heading:
 *   "build me a calculator as a web app" -> "Calculator"
 *   "baue mir einen taschenrechner"      -> "Taschenrechner"
 *   "snake game with score"              -> "Snake game"
 * Falls back to "<KindLabel> app" when no reasonable noun phrase remains.
 */
function deriveAppTitle(goal: string, kind: CodeProjectKind): string {
  const fallback = `${kindLabel(kind)} app`;
  if (!goal) return fallback;
  let s = goal.toLowerCase().trim();
  s = s.replace(/^[\s\p{P}]+/u, '').replace(/[\s\p{P}]+$/u, '');
  // Strip leading imperative phrases (multi-token, EN + DE).
  const stripPrefixes: ReadonlyArray<RegExp> = [
    /^(please|bitte)\s+/i,
    /^(can you|kannst du|könntest du|würdest du)\s+/i,
    /^(build|create|make|generate|write|design|implement|develop)\s+/i,
    /^(baue|erstelle|mache|mach|programmiere|programier|programmiere|entwickle|schreibe|bau)\s+/i,
    /^(me|us|mir|uns)\s+/i,
    /^(a|an|the|einen?|eine|der|die|das)\s+/i,
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const rx of stripPrefixes) {
      const next = s.replace(rx, '');
      if (next !== s) {
        s = next;
        changed = true;
      }
    }
  }
  // Strip trailing context like "as a web app", "im browser", "in python".
  s = s
    .replace(/\s+(as\s+(a|an)\s+.+|in\s+(python|node|javascript|typescript|html|css|js).*)$/i, '')
    .replace(/\s+(im\s+browser|als\s+(web|html|web-?app).*)$/i, '');
  s = s.trim();
  if (s.length === 0) return fallback;
  const words = s.split(/\s+/).slice(0, 4);
  const title = words.join(' ');
  return title.charAt(0).toUpperCase() + title.slice(1);
}
