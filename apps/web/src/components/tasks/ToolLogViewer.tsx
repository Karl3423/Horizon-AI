'use client';

import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { getSocket } from '@/lib/socket';

export function ToolLogViewer({ taskId }: { taskId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    if (!containerRef.current || termRef.current) return;
    const term = new Terminal({
      fontFamily: 'ui-monospace, "Cascadia Mono", "JetBrains Mono", monospace',
      fontSize: 12,
      convertEol: true,
      theme: { background: '#0a0a0a' },
      cursorBlink: false,
      disableStdin: true,
    });
    term.open(containerRef.current);
    termRef.current = term;
    return () => {
      term.dispose();
      termRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!taskId) return;
    const socket = getSocket();
    const onLog = (e: { taskId: string; stream: string; chunk: string }) => {
      if (e.taskId !== taskId) return;
      const prefix =
        e.stream === 'stderr' ? '\x1b[31m' : e.stream === 'system' ? '\x1b[90m' : '';
      termRef.current?.write(prefix + e.chunk + '\x1b[0m');
    };
    socket.emit('task:subscribe', { taskId });
    socket.on('task:log', onLog);
    return () => {
      socket.off('task:log', onLog);
      socket.emit('task:unsubscribe', { taskId });
    };
  }, [taskId]);

  return <div ref={containerRef} className="h-64 w-full rounded-md overflow-hidden border" />;
}
