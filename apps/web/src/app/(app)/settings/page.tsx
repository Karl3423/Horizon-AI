'use client';

import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/Button';

export default function SettingsPage() {
  const { setTheme, theme } = useTheme();
  return (
    <div className="p-6 max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="grid gap-2">
        <h2 className="text-sm font-medium">Appearance</h2>
        <div className="flex gap-2">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <Button
              key={t}
              variant={theme === t ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTheme(t)}
            >
              {t}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
