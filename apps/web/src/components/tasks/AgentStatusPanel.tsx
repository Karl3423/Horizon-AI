'use client';

import { cn } from '@/lib/utils';
import type { TaskDto } from '@horizon/shared-types';

const COLOR: Record<TaskDto['status'], string> = {
  pending: 'bg-zinc-400',
  planning: 'bg-amber-500',
  running: 'bg-blue-500',
  validating: 'bg-purple-500',
  completed: 'bg-emerald-500',
  failed: 'bg-red-500',
  cancelled: 'bg-zinc-500',
};

export function AgentStatusPanel({ task }: { task: TaskDto }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className={cn('size-2 rounded-full', COLOR[task.status])} />
      <span className="font-medium capitalize">{task.status}</span>
      {task.plan && (
        <span className="text-muted-foreground">
          · {task.plan.steps.filter((s) => s.status === 'succeeded').length}/
          {task.plan.steps.length} steps
        </span>
      )}
    </div>
  );
}
