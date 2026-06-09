'use client';

import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { api } from '@/lib/api';
import { Paperclip, SendHorizontal, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

interface AttachmentInProgress {
  readonly id: string;
  readonly name: string;
  readonly status: 'uploading' | 'ready' | 'failed';
}

export interface ChatComposerProps {
  onSend(input: { content: string; attachments?: string[] }): Promise<void> | void;
  disabled?: boolean;
}

export function ChatComposer({ onSend, disabled }: ChatComposerProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentInProgress[]>([]);

  async function handleFileSelect(files: FileList | null): Promise<void> {
    if (!files) return;
    for (const file of Array.from(files)) {
      const placeholder: AttachmentInProgress = {
        id: crypto.randomUUID(),
        name: file.name,
        status: 'uploading',
      };
      setAttachments((s) => [...s, placeholder]);
      try {
        const init = await api.initUpload({
          name: file.name,
          mime: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        });
        const form = new FormData();
        for (const [k, v] of Object.entries(init.fields ?? {})) form.append(k, v);
        form.append('Content-Type', file.type || 'application/octet-stream');
        form.append('file', file);
        await fetch(init.uploadUrl, { method: 'POST', body: form });
        const hash = await sha256Hex(file);
        const finalized = await api.finalizeUpload(init.fileId, {
          storageKey: extractKey(init.uploadUrl, init.fields ?? {}),
          name: file.name,
          sha256: hash,
        });
        setAttachments((s) =>
          s.map((a) => (a.id === placeholder.id ? { ...a, id: finalized.id, status: 'ready' } : a)),
        );
      } catch {
        setAttachments((s) =>
          s.map((a) => (a.id === placeholder.id ? { ...a, status: 'failed' } : a)),
        );
      }
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() && attachments.length === 0) return;
    const ids = attachments.filter((a) => a.status === 'ready').map((a) => a.id);
    await onSend({ content: text, ...(ids.length && { attachments: ids }) });
    setText('');
    setAttachments([]);
  }

  return (
    <form onSubmit={submit} className="border-t bg-background p-3 grid gap-2">
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {attachments.map((a) => (
            <div
              key={a.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs"
            >
              <span className="max-w-[16ch] truncate">{a.name}</span>
              <span className="opacity-60">{a.status}</span>
              <button
                type="button"
                onClick={() => setAttachments((s) => s.filter((x) => x.id !== a.id))}
                className="opacity-60 hover:opacity-100"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <label className="grid place-items-center size-9 rounded-md hover:bg-accent cursor-pointer">
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleFileSelect(e.target.files)}
          />
          <Paperclip className="size-4 opacity-70" />
        </label>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Send a message…"
          rows={1}
          className="flex-1 max-h-40 resize-none"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit(e as unknown as FormEvent);
            }
          }}
        />
        <Button type="submit" disabled={disabled} size="icon">
          <SendHorizontal className="size-4" />
        </Button>
      </div>
    </form>
  );
}

async function sha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function extractKey(uploadUrl: string, fields: Record<string, string>): string {
  return (
    fields.key ?? new URL(uploadUrl).pathname.replace(/^\/+/, '').split('/').slice(1).join('/')
  );
}
