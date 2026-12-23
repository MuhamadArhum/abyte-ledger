'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CalendarRange,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { LEDGER_PAGE_SIZE_OPTIONS, LEDGER_PRESETS } from '@/constants';
import { formatDateString } from '@/lib/dates';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PartyCombobox } from '@/components/shared/party-combobox';
import { buildUrl } from '@/components/shared/pagination';
import type { LedgerPartyDTO, PartyOptionDTO } from '@/types';

export function LedgerControls({
  party,
  partyBalanceMinor,
  partyBalanceKind,
  preset,
  startDate,
  endDate,
  customStart,
  customEnd,
  q,
  pageSize,
  rangeError,
}: {
  party: LedgerPartyDTO;
  partyBalanceMinor: string;
  partyBalanceKind: PartyOptionDTO['balanceKind'];
  preset: string;
  startDate: string | null;
  endDate: string | null;
  customStart: string;
  customEnd: string;
  q: string;
  pageSize: number;
  rangeError: string | null;
}) {
  const router = useRouter();
  const { dateFormat, currencySymbol } = useSettings();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(q);
  const lastCommittedSearch = useRef(q);
  const debouncedSearch = useDebouncedValue(search, 350);
  const [cStart, setCStart] = useState(customStart);
  const [cEnd, setCEnd] = useState(customEnd);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(q);
    lastCommittedSearch.current = q;
  }, [q]);

  useEffect(() => {
    setCStart(customStart);
    setCEnd(customEnd);
  }, [customStart, customEnd]);

  const paramsFor = (patch: Record<string, string | number | undefined>, resetPage = true) => {
    const merged: Record<string, string | number | undefined> = {
      preset: preset === 'all' ? undefined : preset,
      startDate: preset === 'custom' ? (startDate ?? undefined) : undefined,
      endDate: preset === 'custom' ? (endDate ?? undefined) : undefined,
      q: q || undefined,
      pageSize: pageSize === 50 ? undefined : pageSize,
      page: undefined,
      ...patch,
    };
    if (!resetPage && patch.page !== undefined) {
      merged.page = patch.page === 1 ? undefined : patch.page;
    }
    return merged;
  };

  const navigate = (path: string, params: Record<string, string | number | undefined>) => {
    startTransition(() => {
      router.push(buildUrl(path, params));
    });
  };

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed === lastCommittedSearch.current) return;
    lastCommittedSearch.current = trimmed;
    navigate(`/ledger/${party.id}`, paramsFor({ q: trimmed || undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const selectPreset = (value: string) => {
    setLocalError(null);
    if (value === 'custom') {
      navigate(`/ledger/${party.id}`, {
        preset: 'custom',
        startDate: cStart || undefined,
        endDate: cEnd || undefined,
        q: q || undefined,
        pageSize: pageSize === 50 ? undefined : pageSize,
      });
      return;
    }
    navigate(`/ledger/${party.id}`, {
      preset: value === 'all' ? undefined : value,
      q: q || undefined,
      pageSize: pageSize === 50 ? undefined : pageSize,
    });
  };

  const applyCustom = () => {
    if (!cStart || !cEnd) {
      setLocalError('Select both a start date and an end date.');
      return;
    }
    if (cStart > cEnd) {
      setLocalError('End date cannot be before start date.');
      return;
    }
    setLocalError(null);
    navigate(`/ledger/${party.id}`, {
      preset: 'custom',
      startDate: cStart,
      endDate: cEnd,
      q: q || undefined,
      pageSize: pageSize === 50 ? undefined : pageSize,
    });
  };

  const changeParty = (next: PartyOptionDTO | null) => {
    if (!next || next.id === party.id) return;
    navigate(`/ledger/${next.id}`, paramsFor({}));
  };

  const exportParams = {
    type: 'party-ledger',
    partyId: party.id,
    startDate: startDate ?? undefined,
    endDate: endDate ?? undefined,
  };
  const pdfHref = buildUrl('/api/reports/export', { ...exportParams, format: 'pdf' });
  const excelHref = buildUrl('/api/reports/export', { ...exportParams, format: 'xlsx' });
  const printHref = buildUrl('/print/reports', { ...exportParams, autoprint: 1 });

  const rangeLabel =
    startDate && endDate
      ? `${formatDateString(startDate, dateFormat)} – ${formatDateString(endDate, dateFormat)}`
      : startDate
        ? `From ${formatDateString(startDate, dateFormat)}`
        : endDate
          ? `Up to ${formatDateString(endDate, dateFormat)}`
          : 'All Dates';

  const displayError = localError ?? rangeError;

  const selectedParty: PartyOptionDTO = {
    id: party.id,
    partyCode: party.partyCode,
    name: party.name,
    accountType: party.accountType,
    status: party.status,
    balanceMinor: partyBalanceMinor,
    balanceKind: partyBalanceKind,
  };

  return (
    <Card className="ledger-tools py-0 shadow-none print-hide">
      <CardContent className="space-y-2 p-3">
        <div className="grid gap-3 xl:grid-cols-[minmax(0,240px)_1fr] xl:items-center">
          <div className="space-y-1.5">
            <Label className="sr-only">Party</Label>
            <PartyCombobox
              value={party.id}
              selected={selectedParty}
              includeArchived
              onChange={changeParty}
              placeholder="Switch party…"
            />
          </div>
          <div
            className="flex flex-wrap items-center gap-1.5 xl:justify-end"
            role="group"
            aria-label="Ledger date range"
          >
            {LEDGER_PRESETS.map((option) => (
              <Button
                key={option.value}
                aria-pressed={preset === option.value}
                type="button"
                size="sm"
                variant={preset === option.value ? 'secondary' : 'ghost'}
                onClick={() => selectPreset(option.value)}
                disabled={pending}
                className="h-8"
              >
                {option.label}
              </Button>
            ))}
            {pending && <Loader2 className="ml-1 size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="space-y-1">
              <Label htmlFor="ledger-start" className="text-xs">
                Start Date
              </Label>
              <Input
                id="ledger-start"
                type="date"
                value={cStart}
                onChange={(e) => setCStart(e.target.value)}
                className="h-8 w-40 bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ledger-end" className="text-xs">
                End Date
              </Label>
              <Input
                id="ledger-end"
                type="date"
                value={cEnd}
                onChange={(e) => setCEnd(e.target.value)}
                className="h-8 w-40 bg-background"
              />
            </div>
            <Button type="button" size="sm" onClick={applyCustom} disabled={pending} className="h-8">
              Apply Range
            </Button>
          </div>
        )}

        {displayError && (
          <Alert className="border-amber-300 bg-amber-50 py-2 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="size-4" />
            <AlertDescription className="text-xs">{displayError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 border-t pt-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search entries…"
                aria-label="Search ledger rows"
                className="h-8 pl-8 text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <Select
              value={String(pageSize)}
              onValueChange={(v) =>
                navigate(`/ledger/${party.id}`, paramsFor({ pageSize: Number(v) === 50 ? undefined : Number(v) }))
              }
            >
              <SelectTrigger className="h-8 w-[112px] text-xs" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEDGER_PAGE_SIZE_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} rows
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => startTransition(() => router.refresh())}
              disabled={pending}
            >
              <RefreshCw className={`size-3.5 ${pending ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground 2xl:inline-flex">
              <CalendarRange className="size-3.5" /> {rangeLabel}
            </span>
            <Button asChild variant="outline" size="sm" className="h-8">
              <a href={pdfHref} download>
                <FileDown className="size-3.5" /> Export PDF
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-8">
              <a href={excelHref} download>
                <FileSpreadsheet className="size-3.5" /> Export Excel
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-8">
              <a href={printHref} target="_blank" rel="noopener noreferrer">
                <Printer className="size-3.5" /> Print Statement
              </a>
            </Button>
          </div>
        </div>
        <p className={q ? 'text-xs text-muted-foreground' : 'sr-only'}>
          Amounts are shown in {currencySymbol}. Export and print always include the full statement for the selected
          period, regardless of search or page settings.
        </p>
      </CardContent>
    </Card>
  );
}
