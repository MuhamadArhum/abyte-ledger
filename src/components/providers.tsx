'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ThemeProvider, useTheme } from 'next-themes';
import { Toaster } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { SettingsContext, type SettingsContextValue } from '@/hooks/use-settings';
import type { AppSettingsContext } from '@/types';

function ThemeSync({ theme, initial }: { theme: AppSettingsContext['theme']; initial: boolean }) {
  const { setTheme, theme: activeTheme, systemTheme } = useTheme();
  useEffect(() => {
    if (initial) {
      const resolved = theme === 'SYSTEM' ? 'system' : theme === 'DARK' ? 'dark' : 'light';
      setTheme(resolved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!initial) {
      const desired = theme === 'SYSTEM' ? 'system' : theme === 'DARK' ? 'dark' : 'light';
      if (activeTheme !== desired) setTheme(desired);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
  // Keep a stable reference to systemTheme so theme changes react to OS preference changes.
  void systemTheme;
  return null;
}

export function Providers({
  children,
  initialSettings,
}: {
  children: React.ReactNode;
  initialSettings: AppSettingsContext & { updatedAt: string };
}) {
  const [state, setState] = useState<SettingsContextValue>(() => ({
    ...initialSettings,
    applySettings: () => undefined,
  }));

  // Sync with server props after router.refresh() / restore.
  useEffect(() => {
    setState((prev) => ({ ...prev, ...initialSettings }));
  }, [initialSettings]);

  const applySettings = useCallback((patch: Partial<SettingsContextValue>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({ ...state, applySettings }),
    [state, applySettings],
  );

  const themeValue: AppSettingsContext['theme'] = initialSettings.theme;

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ThemeSync theme={themeValue} initial={true} />
      <SettingsContext.Provider value={value}>
        <TooltipProvider delayDuration={250}>
          {children}
          <Toaster position="top-right" richColors closeButton toastOptions={{ duration: 4000 }} />
        </TooltipProvider>
      </SettingsContext.Provider>
    </ThemeProvider>
  );
}
