'use client';

import { use } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { TaskPanel } from '@/components/tasks/TaskPanel';

export default function TaskPage({ params }: { params: Promise<{ taskId: string }> }) {
  const { taskId } = use(params);
  const taskQuery = useQuery({
    queryKey: ['tasks', taskId],
    queryFn: () => api.getTask(taskId),
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return 1500;
      return data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled'
        ? false
        : 2000;
    },
  });
  if (!taskQuery.data) return <div className="p-6 text-sm">Loading…</div>;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl">
        <TaskPanel task={taskQuery.data} />
      </div>
    </div>
  );
}
