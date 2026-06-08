'use client';

import { useState } from 'react';
import { Terminal, ChevronDown, ChevronRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { CodeProjectExecution } from './types';

export function ExecutionOutputBlock({ exec }: { exec: CodeProjectExecution | undefined }) {
  const failed = typeof exec?.exitCode === 'number' && exec.exitCode !== 0;
  const [open, setOpen] = useState<boolean>(failed);
  if (!exec) return null;

  const stdout = exec.stdout?.trim() ?? '';
  const stderr = exec.stderr?.trim() ?? '';
  const exitCode = typeof exec.exitCode === 'number' ? exec.exitCode : null;
  const durationMs = typeof exec.durationMs === 'number' ? exec.durationMs : null;

  return (
    <div className="rounded-md border bg-muted/30 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-muted/50 rounded-md"
      >
        {open ? (
          <ChevronDown className="size-3.5 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="size-3.5 text-muted-foreground shrink-0" />
        )}
        <Terminal className="size-3.5 text-muted-foreground shrink-0" />
        <span className="font-medium">Execution output</span>
        {failed ? (
          <span className="ml-auto inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="size-3.5" />
            exit {exitCode}
          </span>
        ) : exitCode !== null ? (
          <span className="ml-auto inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            exit {exitCode}
          </span>
        ) : null}
        {durationMs !== null && (
          <span className="text-muted-foreground tabular-nums">{durationMs} ms</span>
        )}
      </button>
      {open && (
        <div className="border-t px-3 py-2 space-y-2">
          {stdout.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
                stdout
              </div>
              <pre className="max-h-72 overflow-auto rounded bg-background/60 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                {stdout}
              </pre>
            </div>
          )}
          {stderr.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-1">
                stderr
              </div>
              <pre className="max-h-72 overflow-auto rounded bg-amber-500/5 border border-amber-500/20 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-amber-700 dark:text-amber-300">
                {stderr}
              </pre>
            </div>
          )}
          {stdout.length === 0 && stderr.length === 0 && (
            <div className="text-muted-foreground italic py-1">(no output captured)</div>
          )}
        </div>
      )}
    </div>
  );
}
