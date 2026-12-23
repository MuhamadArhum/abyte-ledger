'use client';

import { classifyBalance } from '@/lib/accounting';
import { formatMinor, formatMoney } from '@/lib/money';
import { useSettings } from '@/hooks/use-settings';
import { cn } from '@/lib/utils';

/** Formats a signed minor-unit amount string, e.g. "-150050" → "-Rs. 1,500.50". */
export function Money({
  minor,
  className,
  showSymbol = true,
  absolute = false,
  showZeroDecimals = true,
}: {
  minor: string | bigint;
  className?: string;
  showSymbol?: boolean;
  absolute?: boolean;
  showZeroDecimals?: boolean;
}) {
  const { currencySymbol } = useSettings();
  const value = typeof minor === 'bigint' ? minor : BigInt(minor || '0');
  const shown = absolute ? (value < 0n ? -value : value) : value;
  const text = showSymbol
    ? formatMoney(shown, currencySymbol)
    : formatMinor(shown, { showDecimals: showZeroDecimals });
  return <span className={cn('tabular-nums', className)}>{text}</span>;
}

/** Signed balance with explicit Dr / Cr / Settled label and colour. Never colour-only. */
export function BalanceText({
  minor,
  className,
  showCurrency = true,
  short = false,
}: {
  minor: string | bigint;
  className?: string;
  showCurrency?: boolean;
  short?: boolean;
}) {
  const { currencySymbol } = useSettings();
  const value = typeof minor === 'bigint' ? minor : BigInt(minor || '0');
  const kind = classifyBalance(value);
  const abs = value < 0n ? -value : value;
  const amount = showCurrency ? formatMoney(abs, currencySymbol) : formatMinor(abs);
  const color =
    kind.kind === 'RECEIVABLE'
      ? 'text-emerald-700 dark:text-emerald-400'
      : kind.kind === 'PAYABLE'
        ? 'text-rose-700 dark:text-rose-400'
        : 'text-slate-600 dark:text-slate-300';
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap font-semibold tabular-nums', color, className)}>
      <span>{amount}</span>
      <span className="rounded bg-current/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
        {kind.kind === 'SETTLED' ? 'Settled' : short ? kind.shortLabel : `${kind.shortLabel} · ${kind.label}`}
      </span>
    </span>
  );
}
