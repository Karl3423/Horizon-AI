'use client';

import { Sun, Moon, LogOut } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from './ui/Button';
import { api } from '@/lib/api';

export function TopBar() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const isDark = (theme ?? resolvedTheme) === 'dark';

  return (
    <header className="h-12 border-b bg-card/50 flex items-center justify-between gap-2 px-3">
      <div className="text-sm font-medium opacity-70">Horizon AI</div>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={async () => {
            await api.logout();
            window.location.href = '/login';
          }}
          aria-label="Logout"
        >
          <LogOut className="size-4" />
        </Button>
      </div>
    </header>
  );
}
