'use client';

import { useId, useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Loader2, UserRound } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { apiFetch } from '@/lib/client';
import { labelFor, ACCOUNT_TYPES } from '@/constants';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { BalanceText } from '@/components/shared/money';
import { cn } from '@/lib/utils';
import type { PartyOptionDTO } from '@/types';

export function PartyCombobox({
  id,
  value,
  selected,
  onChange,
  includeArchived = false,
  disabled = false,
  placeholder = 'Select a party…',
  className,
  triggerClassName,
  invalid = false,
  clearable = false,
}: {
  id?: string;
  value: string;
  selected: PartyOptionDTO | null;
  onChange: (party: PartyOptionDTO | null) => void;
  includeArchived?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  invalid?: boolean;
  clearable?: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [options, setOptions] = useState<PartyOptionDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(
    async (q: string) => {
      const requestId = ++requestRef.current;
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ q, includeArchived: includeArchived ? '1' : '0', limit: '50' });
      const result = await apiFetch<PartyOptionDTO[]>(`/api/parties/options?${params.toString()}`);
      if (requestId !== requestRef.current) return;
      if (result.ok) {
        setOptions(result.data);
      } else {
        setError(result.message);
        setOptions([]);
      }
      setLoading(false);
    },
    [includeArchived],
  );

  useEffect(() => {
    if (!open) return;
    void load(debouncedQuery);
  }, [open, debouncedQuery, load]);

  // Keep the selected option visible if it is archived while includeArchived is false.
  const display = selected && selected.id === value ? selected : null;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox" aria-controls={listId}
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className={cn(
            'flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 py-1 text-left text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30',
            triggerClassName,
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <UserRound className="size-4 shrink-0 text-muted-foreground" />
            {display ? (
              <span className="truncate">
                <span className="font-medium text-foreground">{display.name}</span>
                <span className="ml-1.5 text-xs text-muted-foreground">({display.partyCode})</span>
                {display.status === 'ARCHIVED' && (
                  <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    Archived
                  </span>
                )}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">{placeholder}</span>
            )}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent id={listId} className={cn('w-[var(--radix-popover-trigger-width)] min-w-[280px] p-0', className)} align="start">
        <Command shouldFilter={false} className="rounded-lg">
          <CommandInput placeholder="Search by name, party ID or phone…" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-72">
            {loading && (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Searching…
              </div>
            )}
            {!loading && error && <div className="px-3 py-4 text-center text-xs text-destructive">{error}</div>}
            {!loading && !error && options.length === 0 && (
              <CommandEmpty>{query.trim() ? 'No parties match your search.' : 'No parties available.'}</CommandEmpty>
            )}
            {!loading && !error && options.length > 0 && (
              <CommandGroup>
                {clearable && (
                  <CommandItem
                    value="__all__"
                    onSelect={() => {
                      onChange(null);
                      setOpen(false);
                    }}
                    className="text-muted-foreground"
                  >
                    All parties
                  </CommandItem>
                )}
                {options.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={option.id}
                    onSelect={() => {
                      onChange(option);
                      setOpen(false);
                    }}
                    className="flex items-start justify-between gap-3"
                  >
                    <span className="flex min-w-0 items-start gap-2">
                      <Check className={cn('mt-0.5 size-4 shrink-0', value === option.id ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {option.name}
                          {option.status === 'ARCHIVED' && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              Archived
                            </span>
                          )}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {option.partyCode} · {labelFor(ACCOUNT_TYPES, option.accountType)}
                        </span>
                      </span>
                    </span>
                    <BalanceText minor={option.balanceMinor} className="mt-0.5 text-[11px]" showCurrency={false} short />
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
