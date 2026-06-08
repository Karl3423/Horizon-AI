import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export default function HomePage() {
  return (
    <div className="h-full grid place-items-center">
      <div className="max-w-md text-center space-y-4 p-6">
        <h1 className="text-3xl font-semibold">Horizon AI</h1>
        <p className="text-muted-foreground">
          Your autonomous AI agent — start a new chat or open an existing task.
        </p>
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link href="/tasks">View tasks</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/files">My files</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
