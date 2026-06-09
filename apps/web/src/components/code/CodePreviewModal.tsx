'use client';

import { api, getAccessToken } from '@/lib/api';
import { ExternalLink, Globe, RefreshCw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CodeProjectDeliverable, CodeProjectPreview } from './types';

interface FetchedFile {
  readonly path: string;
  readonly bytes: ArrayBuffer;
  readonly mime: string;
}

export type CodePreviewMode = 'live' | 'srcdoc';

/**
 * CodePreviewModal — renders a static HTML/CSS/JS bundle inside a sandboxed
 * iframe. Strategy:
 *  1. Fetch every project file from S3.
 *  2. Build object URLs (`URL.createObjectURL(blob)`) for every non-HTML file.
 *  3. Rewrite relative `<script src="...">`, `<link href="...">`,
 *     `<img src="...">`, etc. inside the entry HTML to point at those object URLs.
 *  4. Drop the rewritten HTML into a sandboxed iframe via `srcdoc`.
 *
 * The iframe runs with `sandbox="allow-scripts"` so the page CAN run JS but
 * CANNOT touch the parent origin (cookies, storage, navigation).
 */
export function CodePreviewModal({
  files,
  entrypoint,
  preview,
  onClose,
}: {
  files: ReadonlyArray<CodeProjectDeliverable>;
  entrypoint: string;
  /** If present, use the live HTTP-server proxied URL instead of srcdoc. */
  preview?: CodeProjectPreview | null;
  onClose: () => void;
}) {
  const mode: CodePreviewMode = preview?.url ? 'live' : 'srcdoc';

  // Live mode: append `?token=` so the iframe load passes API auth on
  // the very first request. The API sets a path-scoped cookie that
  // covers subsequent sub-resource fetches (css/js/img).
  const liveUrl = useMemo(() => {
    if (mode !== 'live' || !preview?.url) return null;
    const token = getAccessToken();
    if (!token) return preview.url;
    const sep = preview.url.includes('?') ? '&' : '?';
    return `${preview.url}${sep}token=${encodeURIComponent(token)}`;
  }, [mode, preview?.url]);

  const [srcdoc, setSrcdoc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: generation is a manual reload trigger
  useEffect(() => {
    if (mode === 'live') {
      // Live mode loads directly via iframe src — no fetch needed.
      setSrcdoc(null);
      setError(null);
      return;
    }
    let cancelled = false;
    const objectUrls: string[] = [];
    setSrcdoc(null);
    setError(null);

    (async () => {
      try {
        const fetched = await Promise.all(
          files
            .filter((f) => f.fileId)
            .map(async (f): Promise<FetchedFile | null> => {
              try {
                const meta = await api.getFile(f.fileId!, true);
                const url = (meta as unknown as { downloadUrl?: string }).downloadUrl;
                if (!url) return null;
                const r = await fetch(url);
                const bytes = await r.arrayBuffer();
                const mime = (meta as unknown as { mime?: string }).mime ?? guessMime(f.relPath);
                return { path: f.relPath, bytes, mime };
              } catch {
                return null;
              }
            }),
        );
        if (cancelled) return;
        const present = fetched.filter((x): x is FetchedFile => x !== null);
        const entryFile = present.find((f) => normalize(f.path) === normalize(entrypoint));
        if (!entryFile) {
          setError(`entrypoint ${entrypoint} not found in deliverables`);
          return;
        }

        const urlMap = new Map<string, string>();
        for (const f of present) {
          if (f.path === entryFile.path) continue;
          const blob = new Blob([f.bytes], { type: f.mime });
          const url = URL.createObjectURL(blob);
          urlMap.set(normalize(f.path), url);
          objectUrls.push(url);
        }

        const html = new TextDecoder().decode(entryFile.bytes);
        const rewritten = rewriteRelativeUrls(html, urlMap);
        setSrcdoc(rewritten);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      for (const u of objectUrls) URL.revokeObjectURL(u);
    };
  }, [files, entrypoint, generation, mode]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss; keyboard users use the Close button or Escape
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: wrapper only stops click propagation */}
      <div
        className="bg-background border rounded-lg shadow-2xl w-full max-w-6xl h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Globe className="size-4 text-primary shrink-0" />
            <div className="text-sm font-medium truncate">{entrypoint}</div>
            {mode === 'live' && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-emerald-600">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                live
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {mode === 'live' && preview?.url && (
              <a
                href={liveUrl ?? preview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md p-1 hover:bg-accent"
                aria-label="Open in new tab"
              >
                <ExternalLink className="size-4" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setGeneration((g) => g + 1)}
              className="rounded-md p-1 hover:bg-accent"
              aria-label="Reload preview"
            >
              <RefreshCw className="size-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 hover:bg-accent"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>
        <div className="flex-1 min-h-0 bg-white">
          {mode === 'live' && liveUrl ? (
            <iframe
              key={`live-${generation}`}
              title={`preview ${entrypoint}`}
              src={liveUrl}
              sandbox="allow-scripts allow-pointer-lock allow-popups allow-forms allow-same-origin"
              className="w-full h-full border-0 bg-white"
            />
          ) : error ? (
            <div className="p-6 text-xs text-red-500">Preview failed: {error}</div>
          ) : srcdoc === null ? (
            <div className="p-6 text-xs text-muted-foreground">loading preview…</div>
          ) : (
            <iframe
              key={`srcdoc-${generation}`}
              title={`preview ${entrypoint}`}
              srcDoc={srcdoc}
              sandbox="allow-scripts allow-pointer-lock allow-popups"
              className="w-full h-full border-0 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function normalize(p: string): string {
  return p.replace(/^\.?\/+/, '').toLowerCase();
}

function rewriteRelativeUrls(html: string, urlMap: Map<string, string>): string {
  // Replaces src="..." / href="..." / data-src="..." values that point at
  // workspace-relative paths with the corresponding object URL. Leaves
  // absolute http(s)://, // and data: URLs untouched.
  return html.replace(
    /\b(src|href|data-src)\s*=\s*(["'])([^"']+)(["'])/gi,
    (full, attr: string, q1: string, raw: string, q2: string) => {
      const trimmed = raw.trim();
      if (
        /^(https?:|\/\/|data:|blob:|mailto:|#|javascript:)/i.test(trimmed) ||
        trimmed.length === 0
      ) {
        return full;
      }
      const norm = normalize(trimmed.split('?')[0] ?? trimmed);
      const replacement = urlMap.get(norm);
      if (!replacement) return full;
      return `${attr}=${q1}${replacement}${q2}`;
    },
  );
}

function guessMime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'text/html';
    case 'js':
    case 'mjs':
      return 'application/javascript';
    case 'css':
      return 'text/css';
    case 'json':
      return 'application/json';
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'wasm':
      return 'application/wasm';
    default:
      return 'application/octet-stream';
  }
}
