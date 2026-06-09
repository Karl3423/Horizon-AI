'use client';

import { ChatComposer } from '@/components/chat/ChatComposer';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { type CodeProjectMeta, readCodeProject } from '@/components/code/types';
import { TaskPanel } from '@/components/tasks/TaskPanel';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import type { MessageDto, TaskDto } from '@horizon/shared-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { use, useEffect, useMemo, useRef, useState } from 'react';

export default function ChatPage({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = use(params);
  const qc = useQueryClient();
  const [activeTask, setActiveTask] = useState<TaskDto | null>(null);
  const [streaming, setStreaming] = useState<string>('');
  const endRef = useRef<HTMLDivElement>(null);

  const messagesQuery = useQuery({
    queryKey: ['chats', chatId, 'messages'],
    queryFn: () => api.getMessages(chatId),
    retry: 1,
    refetchOnWindowFocus: false,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll when new messages or streamed text arrive
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messagesQuery.data, streaming]);

  const activeTaskId = activeTask?.id ?? null;
  useEffect(() => {
    if (!activeTaskId) return;
    const socket = getSocket();
    socket.emit('task:subscribe', { taskId: activeTaskId });
    const onLog = (e: { taskId: string; stream: string; chunk: string }) => {
      if (e.taskId !== activeTaskId) return;
      if (e.stream === 'stdout' || e.stream === 'system') {
        setStreaming((s) => s + e.chunk);
      }
    };
    const onUpdate = (e: { taskId: string; status: string }) => {
      if (e.taskId !== activeTaskId) return;
      setActiveTask((t) => (t ? { ...t, status: e.status as TaskDto['status'] } : t));
      if (e.status === 'completed' || e.status === 'failed' || e.status === 'cancelled') {
        setStreaming('');
        qc.invalidateQueries({ queryKey: ['chats', chatId, 'messages'] });
        socket.emit('task:unsubscribe', { taskId: activeTaskId });
      }
    };
    socket.on('task:log', onLog);
    socket.on('task:update', onUpdate);
    return () => {
      socket.off('task:log', onLog);
      socket.off('task:update', onUpdate);
      socket.emit('task:unsubscribe', { taskId: activeTaskId });
    };
  }, [activeTaskId, chatId, qc]);

  async function send(input: { content: string; attachments?: string[] }) {
    const res = await api.sendMessage(chatId, {
      content: input.content,
      ...(input.attachments && { attachments: input.attachments }),
    });
    qc.setQueryData<MessageDto[]>(['chats', chatId, 'messages'], (prev) => {
      const base = prev ? [...prev, res.message] : [res.message];
      return res.reply ? [...base, res.reply] : base;
    });
    setStreaming('');
    setActiveTask(res.task);
  }

  const isAgentWorking =
    !!activeTask &&
    (activeTask.status === 'pending' ||
      activeTask.status === 'planning' ||
      activeTask.status === 'running' ||
      activeTask.status === 'validating');

  // Find the latest assistant message that carries a taskId. We use it to
  // surface a context-aware mode-hint when no task is active ("you can
  // say 'run it', 'add a feature', 'open in preview'").
  const latestTaskIdInThread = useMemo(() => {
    const list = messagesQuery.data ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i]!;
      if (m.role === 'assistant' && m.taskId) return m.taskId;
    }
    return null;
  }, [messagesQuery.data]);

  const latestTaskQuery = useQuery({
    queryKey: ['tasks', latestTaskIdInThread],
    queryFn: () => api.getTask(latestTaskIdInThread!),
    enabled: !!latestTaskIdInThread && !activeTask,
    staleTime: 60_000,
    retry: 0,
  });
  const latestCodeProject = readCodeProject((latestTaskQuery.data as TaskDto | undefined) ?? null);

  return (
    <div className="grid h-full grid-cols-1 lg:grid-cols-[1fr_360px]">
      <section className="flex flex-col h-full overflow-hidden">
        <div className="flex-1 overflow-y-auto px-4">
          <div className="mx-auto max-w-3xl py-4">
            {messagesQuery.isError && (
              <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-500">
                Konnte Nachrichten nicht laden:{' '}
                {(messagesQuery.error as Error)?.message ?? 'Unbekannter Fehler'}
              </div>
            )}
            {messagesQuery.data?.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
            {streaming && (
              <MessageBubble
                message={{
                  id: 'streaming' as never,
                  chatId: chatId as never,
                  role: 'assistant',
                  content: [{ type: 'text', text: streaming }],
                  createdAt: new Date().toISOString(),
                }}
                streaming={streaming}
              />
            )}
            {isAgentWorking && !streaming && (
              <ThinkingBubble status={activeTask?.status ?? 'pending'} />
            )}
            {activeTask?.status === 'failed' && (
              <ErrorBubble message={activeTask.errorMessage ?? 'Task failed'} />
            )}
            <div ref={endRef} />
          </div>
        </div>
        <ChatComposer onSend={send} disabled={isAgentWorking} />
      </section>
      <aside className="hidden lg:block border-l overflow-y-auto bg-card/30">
        {activeTask ? (
          <TaskPanel task={activeTask} />
        ) : (
          <ChatModeHint codeProject={latestCodeProject} />
        )}
      </aside>
    </div>
  );
}

function ThinkingBubble({ status }: { status: TaskDto['status'] }) {
  const label =
    status === 'pending'
      ? 'Agent wird gestartet…'
      : status === 'planning'
        ? 'Agent plant…'
        : status === 'running'
          ? 'Agent arbeitet…'
          : status === 'validating'
            ? 'Agent prüft das Ergebnis…'
            : 'Agent denkt nach…';
  return (
    <div className="my-2 flex justify-start">
      <div className="flex items-center gap-2 rounded-2xl bg-muted px-4 py-2 text-sm text-muted-foreground">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
        </span>
        <span>{label}</span>
        <span className="inline-flex gap-0.5">
          <span className="h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:-0.3s]" />
          <span className="h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:-0.15s]" />
          <span className="h-1 w-1 animate-bounce rounded-full bg-current" />
        </span>
      </div>
    </div>
  );
}

function ErrorBubble({ message }: { message: string }) {
  return (
    <div className="my-2 flex justify-start">
      <div className="max-w-[80%] rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm text-red-500">
        <div className="font-semibold mb-0.5">Agent-Fehler</div>
        <div className="whitespace-pre-wrap">{message}</div>
      </div>
    </div>
  );
}

function ChatModeHint({
  codeProject,
}: {
  codeProject?: CodeProjectMeta | null;
}) {
  if (codeProject) {
    const isWeb = codeProject.kind === 'web';
    const suggestions: string[] = [];
    if (isWeb) {
      suggestions.push('"open it" — start a live preview server');
      suggestions.push('"add a feature" — iterate on the design');
    } else {
      suggestions.push(`"run it" — execute ${codeProject.entrypoint}`);
      suggestions.push('"add a feature" — extend the script');
    }
    suggestions.push('"fix the bug in …" — edit a specific part');
    return (
      <div className="flex h-full flex-col gap-4 p-6 text-sm">
        <div className="rounded-lg border bg-primary/5 px-4 py-3">
          <div className="text-xs uppercase tracking-wide text-primary mb-1">Last project</div>
          <div className="font-mono text-sm">{codeProject.entrypoint}</div>
          <div className="text-[11px] text-muted-foreground">
            {codeProject.kind} project
            {codeProject.preview?.url ? ' · live preview is up' : ''}
          </div>
        </div>
        <div className="font-semibold text-foreground">Try a follow-up</div>
        <ul className="space-y-2 text-muted-foreground">
          {suggestions.map((s) => (
            <li key={s} className="flex items-start gap-2">
              <span className="text-primary mt-0.5">›</span>
              <span>{s}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
          Your previous project source is still available — follow-ups rehydrate it into the new
          task automatically, no need to re-upload or re-paste anything.
        </p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col justify-center gap-3 p-6 text-sm text-muted-foreground">
      <div className="font-semibold text-foreground">No active task</div>
      <p>
        Conversational replies (greetings, simple Q&amp;A) run in <strong>chat mode</strong> and
        don&apos;t open a task panel. When you ask for a deliverable — a report, document, analysis,
        code, or anything that should produce a file — the agent switches to{' '}
        <strong>task mode</strong> and the workspace appears here.
      </p>
    </div>
  );
}
