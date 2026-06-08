'use client';

import type { TaskDto, StepDto } from '@horizon/shared-types';
import { CheckCircle2, Circle, CircleX, Loader2 } from 'lucide-react';

export function TaskTimeline({ task }: { task: TaskDto }) {
  const steps = task.plan?.steps ?? [];
  return (
    <ol className="grid gap-2 text-sm">
      {steps.map((s) => (
        <StepRow key={s.id} step={s} />
      ))}
      {steps.length === 0 && (
        <li className="text-xs text-muted-foreground">Planning…</li>
      )}
    </ol>
  );
}

function StepRow({ step }: { step: StepDto }) {
  return (
    <li className="flex items-start gap-2 rounded-md border bg-card/40 px-3 py-2">
      <StatusIcon status={step.status} />
      <div className="flex-1 min-w-0">
        <div className="font-medium leading-tight">{step.description}</div>
        {step.toolId && (
          <div className="text-xs text-muted-foreground">tool: {step.toolId}</div>
        )}
        {step.errorMessage && (
          <div className="text-xs text-red-500">{step.errorMessage}</div>
        )}
      </div>
    </li>
  );
}

function StatusIcon({ status }: { status: StepDto['status'] }) {
  if (status === 'succeeded') return <CheckCircle2 className="size-4 text-emerald-500 mt-0.5" />;
  if (status === 'failed') return <CircleX className="size-4 text-red-500 mt-0.5" />;
  if (status === 'running') return <Loader2 className="size-4 animate-spin mt-0.5" />;
  return <Circle className="size-4 text-muted-foreground mt-0.5" />;
}
