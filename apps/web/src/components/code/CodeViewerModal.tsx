'use client';

import { api } from '@/lib/api';
import { FileCode, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CodeProjectDeliverable } from './types';
import { formatBytes } from './types';

interface FileBody {
  readonly path: string;
  readonly content: string;
  readonly sizeBytes: number;
  readonly error?: string;
}

export function CodeViewerModal({
  files,
  initialPath,
  onClose,
}: {
  files: ReadonlyArray<CodeProjectDeliverable>;
  initialPath?: string;
  onClose: () => void;
}) {
  const [bodies, setBodies] = useState<Record<string, FileBody>>({});
  const [active, setActive] = useState<string>(initialPath ?? files[0]?.relPath ?? '');

  useEffect(() => {
    let cancelled = false;
    if (!active || bodies[active]) return;
    const target = files.find((f) => f.relPath === active);
    if (!target?.fileId) {
      setBodies((b) => ({
        ...b,
        [active]: { path: active, content: '', sizeBytes: 0, error: 'No fileId' },
      }));
      return;
    }
    (async () => {
      try {
        const meta = await api.getFile(target.fileId!, true);
        const url = (meta as unknown as { downloadUrl?: string }).downloadUrl;
        if (!url) throw new Error('No download URL');
        const res = await fetch(url);
        const text = await res.text();
        if (!cancelled) {
          setBodies((b) => ({
            ...b,
            [active]: {
              path: active,
              content: text,
              sizeBytes: target.sizeBytes ?? text.length,
            },
          }));
        }
      } catch (e) {
        if (!cancelled) {
          setBodies((b) => ({
            ...b,
            [active]: {
              path: active,
              content: '',
              sizeBytes: 0,
              error: e instanceof Error ? e.message : String(e),
            },
          }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, bodies, files]);

  const body = bodies[active];

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss; keyboard users use the Close button or Escape
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: wrapper only stops click propagation */}
      <div
        className="bg-background border rounded-lg shadow-2xl w-full max-w-5xl h-[80vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between border-b px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode className="size-4 text-primary shrink-0" />
            <div className="text-sm font-medium truncate">{active || 'No file selected'}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-accent"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="flex-1 grid grid-cols-[220px_1fr] min-h-0">
          <aside className="border-r overflow-y-auto bg-muted/20">
            <ul className="py-2">
              {files.map((f) => (
                <li key={f.relPath}>
                  <button
                    type="button"
                    onClick={() => setActive(f.relPath)}
                    className={`w-full text-left px-3 py-1.5 text-xs font-mono truncate hover:bg-accent ${
                      f.relPath === active ? 'bg-accent text-foreground' : 'text-muted-foreground'
                    }`}
                    title={f.relPath}
                  >
                    {f.relPath}
                    {f.sizeBytes !== undefined && (
                      <span className="ml-2 text-[10px] text-muted-foreground">
                        {formatBytes(f.sizeBytes)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          <main className="overflow-auto bg-background min-w-0">
            {!body ? (
              <div className="p-6 text-xs text-muted-foreground">loading…</div>
            ) : body.error ? (
              <div className="p-6 text-xs text-red-500">Failed to load: {body.error}</div>
            ) : (
              <pre
                className={`m-0 p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-words language-${guessLang(active)}`}
              >
                {body.content || '(empty file)'}
              </pre>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

function guessLang(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'py':
      return 'python';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'json':
      return 'json';
    case 'md':
      return 'markdown';
    case 'sh':
    case 'bash':
      return 'bash';
    default:
      return ext || 'text';
  }
}
