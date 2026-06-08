'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { AgentStatusPanel } from '@/components/tasks/AgentStatusPanel';
import { Card, CardContent } from '@/components/ui/Card';

export default function TasksPage() {
  const tasksQuery = useQuery({ queryKey: ['tasks'], queryFn: () => api.listTasks() });
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-semibold mb-4">Tasks</h1>
      <div className="grid gap-3">
        {tasksQuery.data?.map((t) => (
          <Link key={t.id} href={`/tasks/${t.id}`}>
            <Card className="hover:bg-accent/50 transition-colors">
              <CardContent className="p-4 space-y-1">
                <div className="text-sm font-medium line-clamp-2">{t.goal}</div>
                <AgentStatusPanel task={t} />
                <div className="text-xs text-muted-foreground">
                  {new Date(t.createdAt).toLocaleString()}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
        {tasksQuery.data?.length === 0 && (
          <div className="text-sm text-muted-foreground">No tasks yet.</div>
        )}
      </div>
    </div>
  );
}
