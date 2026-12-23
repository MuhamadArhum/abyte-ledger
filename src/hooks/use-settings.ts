'use client';

import { createContext, useContext } from 'react';
import type { AppSettingsContext } from '@/types';

export type SettingsContextValue = AppSettingsContext & {
  updatedAt: string;
  /** Update the in-memory settings immediately after a successful save. */
  applySettings: (patch: Partial<SettingsContextValue>) => void;
};

export const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used within SettingsProvider');
  }
  return ctx;
}
