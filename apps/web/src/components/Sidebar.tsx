'use client';

import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import {
  MessageSquare,
  Plus,
  ListChecks,
  Files,
  Settings,
  Pencil,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import {
  useState,
  useRef,
  useEffect,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type { ChatDto } from '@horizon/shared-types';
import { api } from '@/lib/api';
import { Button } from './ui/Button';
import { cn } from '@/lib/utils';

export function Sidebar() {
  const pathname = usePathname();
  const qc = useQueryClient();

  const chatsQuery = useQuery({
    queryKey: ['chats'],
    queryFn: () => api.listChats(),
  });

  const newChat = useMutation({
    mutationFn: () => api.createChat({}),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['chats'] });
      window.location.href = `/chat/${c.id}`;
    },
  });

  return (
    <aside className="hidden md:flex w-64 shrink-0 flex-col gap-2 border-r bg-card/40 p-3">
      <div className="flex items-center gap-2 px-2 py-3">
        <div className="size-8 rounded-md bg-primary text-primary-foreground grid place-items-center font-bold">
          H
        </div>
        <div className="text-sm font-semibold">Horizon AI</div>
      </div>
      <Button
        size="sm"
        className="w-full justify-start"
        onClick={() => newChat.mutate()}
        disabled={newChat.isPending}
      >
        <Plus className="size-4" />
        New chat
      </Button>
      {newChat.isError && (
        <div className="text-xs text-red-500 px-2">
          {(newChat.error as Error)?.message ?? 'Failed to create chat'}
        </div>
      )}
      <nav className="mt-2 grid gap-0.5">
        <NavLink href="/tasks" active={pathname === '/tasks'}>
          <ListChecks className="size-4" /> Tasks
        </NavLink>
        <NavLink href="/files" active={pathname === '/files'}>
          <Files className="size-4" /> Files
        </NavLink>
        <NavLink href="/settings" active={pathname === '/settings'}>
          <Settings className="size-4" /> Settings
        </NavLink>
      </nav>
      <div className="mt-4 px-2 text-xs uppercase tracking-wider text-muted-foreground">Chats</div>
      <div className="flex-1 overflow-y-auto">
        {chatsQuery.data?.map((c) => (
          <ChatRow key={c.id} chat={c} active={pathname === `/chat/${c.id}`} />
        ))}
        {chatsQuery.isLoading && (
          <div className="px-2 py-1 text-xs text-muted-foreground">Loading…</div>
        )}
        {chatsQuery.data?.length === 0 && (
          <div className="px-2 py-1 text-xs text-muted-foreground">No chats yet</div>
        )}
      </div>
    </aside>
  );
}

function ChatRow({ chat, active }: { chat: ChatDto; active: boolean }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(chat.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(chat.title);
  }, [chat.title, editing]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const rename = useMutation({
    mutationFn: (title: string) => api.renameChat(chat.id, title),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['chats'] });
      setEditing(false);
    },
  });

  const del = useMutation({
    mutationFn: () => api.deleteChat(chat.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['chats'] });
      if (active) router.push('/');
    },
  });

  const commitRename = () => {
    const next = draft.trim();
    if (next.length === 0 || next === chat.title) {
      setEditing(false);
      setDraft(chat.title);
      return;
    }
    rename.mutate(next);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(false);
      setDraft(chat.title);
    }
  };

  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const confirmDelete = (e: MouseEvent) => {
    stop(e);
    if (del.isPending) return;
    const ok =
      typeof window !== 'undefined' &&
      window.confirm(`Chat "${chat.title}" wirklich löschen? Alle Nachrichten gehen verloren.`);
    if (ok) del.mutate();
  };

  if (editing) {
    return (
      <div
        className={cn(
          'group flex items-center gap-1 rounded-md px-2 py-1 text-sm',
          active && 'bg-accent',
        )}
      >
        <MessageSquare className="size-3.5 opacity-70 shrink-0" />
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={commitRename}
          disabled={rename.isPending}
          maxLength={120}
          className="flex-1 min-w-0 bg-transparent text-sm outline-none border-b border-primary/40 focus:border-primary"
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            stop(e);
            commitRename();
          }}
          className="rounded p-1 text-muted-foreground hover:bg-accent-foreground/10 hover:text-foreground"
          aria-label="Save"
        >
          <Check className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            stop(e);
            setEditing(false);
            setDraft(chat.title);
          }}
          className="rounded p-1 text-muted-foreground hover:bg-accent-foreground/10 hover:text-foreground"
          aria-label="Cancel"
        >
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <Link
      href={`/chat/${chat.id}`}
      className={cn(
        'group relative flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent',
        active && 'bg-accent',
        del.isPending && 'opacity-50 pointer-events-none',
      )}
    >
      <MessageSquare className="size-3.5 opacity-70 shrink-0" />
      <span className="truncate flex-1 min-w-0">{chat.title}</span>
      <span
        className={cn(
          'flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity',
        )}
      >
        <button
          type="button"
          onClick={(e) => {
            stop(e);
            setEditing(true);
          }}
          className="rounded p-1 text-muted-foreground hover:bg-accent-foreground/10 hover:text-foreground"
          aria-label="Rename chat"
          title="Rename"
        >
          <Pencil className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={confirmDelete}
          disabled={del.isPending}
          className="rounded p-1 text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
          aria-label="Delete chat"
          title="Delete"
        >
          <Trash2 className="size-3.5" />
        </button>
      </span>
    </Link>
  );
}

function NavLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent',
        active && 'bg-accent',
      )}
    >
      {children}
    </Link>
  );
}
