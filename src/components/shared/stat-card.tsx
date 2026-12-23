import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const toneStyles = {
  default: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
} as const;

export type StatTone = keyof typeof toneStyles;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  className,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <Card className={cn('gap-0 overflow-hidden py-0 shadow-none', className)}>
      <CardContent className="flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
          <div
            className={cn(
              'break-words text-lg font-bold leading-tight tracking-tight text-foreground tabular-nums sm:text-xl',
              valueClassName,
            )}
          >
            {value}
          </div>
          {hint && <div className="text-[11px] leading-snug text-muted-foreground">{hint}</div>}
        </div>
        {Icon && (
          <span
            className={cn('hidden sm:flex size-9 shrink-0 items-center justify-center rounded-lg', toneStyles[tone])}
          >
            <Icon className="size-[18px]" />
          </span>
        )}
      </CardContent>
    </Card>
  );
}
