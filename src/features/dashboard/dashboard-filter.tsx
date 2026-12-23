'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarRange, Loader2 } from 'lucide-react';
import { DASHBOARD_PRESETS } from '@/constants';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export function DashboardFilter({
  preset,
  startDate,
  endDate,
  rangeLabel,
}: {
  preset: string;
  startDate: string;
  endDate: string;
  rangeLabel: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [customStart, setCustomStart] = useState(startDate);
  const [customEnd, setCustomEnd] = useState(endDate);
  const [localError, setLocalError] = useState<string | null>(null);
  const effectivePreset = preset === 'custom' ? 'custom' : preset;

  const apply = (params: Record<string, string>) => {
    const search = new URLSearchParams(params);
    startTransition(() => {
      router.push(`/?${search.toString()}`);
    });
  };

  const selectPreset = (value: string) => {
    setLocalError(null);
    if (value === 'custom') {
      apply({ preset: 'custom', startDate: customStart, endDate: customEnd });
    } else {
      apply({ preset: value });
    }
  };

  const applyCustom = () => {
    if (!customStart || !customEnd) {
      setLocalError('Select both a start date and an end date.');
      return;
    }
    if (customStart > customEnd) {
      setLocalError('End date cannot be before start date.');
      return;
    }
    setLocalError(null);
    apply({ preset: 'custom', startDate: customStart, endDate: customEnd });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Dashboard date range">
          {DASHBOARD_PRESETS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={effectivePreset === option.value ? 'default' : 'outline'}
              onClick={() => selectPreset(option.value)}
              disabled={pending}
              className="h-8"
            >
              {option.label}
            </Button>
          ))}
          {pending && <Loader2 className="ml-1 size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        </div>
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CalendarRange className="size-3.5" />
          Showing: <span className="text-foreground">{rangeLabel}</span>
        </p>
      </div>

      {effectivePreset === 'custom' && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
          <div className="space-y-1">
            <Label htmlFor="dash-filter-start" className="text-xs">
              Start Date
            </Label>
            <Input
              id="dash-filter-start"
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="h-8 w-40 bg-background"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dash-filter-end" className="text-xs">
              End Date
            </Label>
            <Input
              id="dash-filter-end"
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="h-8 w-40 bg-background"
            />
          </div>
          <Button type="button" size="sm" onClick={applyCustom} disabled={pending} className="h-8">
            Apply Range
          </Button>
          {localError && (
            <p role="alert" className="w-full text-xs text-destructive">
              {localError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function DashboardFilterError({ message }: { message: string }) {
  return (
    <p role="alert" className={cn('text-xs font-medium text-destructive')}>
      {message}
    </p>
  );
}
