'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowDownCircle,
  ArrowUp,
  ArrowUpDown,
  ArrowUpCircle,
  BookOpen,
  Eye,
  FileDown,
  FileSpreadsheet,
  FilterX,
  Loader2,
  MoreHorizontal,
  Pencil,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { PAYMENT_METHODS, PAGE_SIZE_OPTIONS, labelFor } from '@/constants';
import { apiFetch } from '@/lib/client';
import { formatDateString } from '@/lib/dates';
import { formatMinor } from '@/lib/money';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useSettings } from '@/hooks/use-settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Pagination, buildUrl } from '@/components/shared/pagination';
import { PartyCombobox } from '@/components/shared/party-combobox';
import { cn } from '@/lib/utils';
import type { PartyOptionDTO, TransactionDTO, TransactionListResult } from '@/types';
import type { TransactionListQuery } from '@/validations/transaction';

type SortField = TransactionListQuery['sortBy'];
type PendingAction = { type: 'delete' | 'restore'; txn: TransactionDTO } | null;

const SORTABLE: Array<{ field: SortField; label: string; align?: 'left' | 'right' | 'center' }> = [
  { field: 'transactionDate', label: 'Date' },
  { field: 'transactionNumber', label: 'Transaction No.' },
  { field: 'partyName', label: 'Party' },
];

const VIEWS = [
  { value: 'active', label: 'Active' },
  { value: 'deleted', label: 'Deleted' },
  { value: 'all', label: 'All' },
] as const;

function filterQueryParams(query: TransactionListQuery) {
  return {
    q: query.q || undefined,
    minAmount: query.minAmount,
    maxAmount: query.maxAmount,
    partyId: query.partyId === 'ALL' ? undefined : query.partyId,
    transactionType: query.type === 'ALL' ? undefined : query.type,
    paymentMethod: query.paymentMethod === 'ALL' ? undefined : query.paymentMethod,
    startDate: query.startDate || undefined,
    endDate: query.endDate || undefined,
  };
}

export function TransactionsTable({
  result,
  query,
  initialParty,
}: {
  result: TransactionListResult;
  query: TransactionListQuery;
  initialParty: PartyOptionDTO | null;
}) {
  const router = useRouter();
  const { currencySymbol, dateFormat } = useSettings();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(query.q);
  const lastCommittedSearch = useRef(query.q);
  const debouncedSearch = useDebouncedValue(search, 350);

  const [party, setParty] = useState<PartyOptionDTO | null>(initialParty);
  const [startDate, setStartDate] = useState(query.startDate ?? '');
  const [endDate, setEndDate] = useState(query.endDate ?? '');
  const [minAmount, setMinAmount] = useState(query.minAmount ?? '');
  const [maxAmount, setMaxAmount] = useState(query.maxAmount ?? '');

  const [action, setAction] = useState<PendingAction>(null);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    setSearch(query.q);
    lastCommittedSearch.current = query.q;
  }, [query.q]);

  useEffect(() => {
    setParty(initialParty);
  }, [initialParty]);

  useEffect(() => {
    setStartDate(query.startDate ?? '');
    setEndDate(query.endDate ?? '');
    setMinAmount(query.minAmount ?? '');
    setMaxAmount(query.maxAmount ?? '');
  }, [query.startDate, query.endDate, query.minAmount, query.maxAmount]);

  const paramsFor = (patch: Record<string, string | number | undefined>, resetPage = true) => {
    const merged: Record<string, string | number | undefined> = {
      q: query.q || undefined,
      partyId: query.partyId === 'ALL' ? undefined : query.partyId,
      type: query.type === 'ALL' ? undefined : query.type,
      paymentMethod: query.paymentMethod === 'ALL' ? undefined : query.paymentMethod,
      startDate: query.startDate || undefined,
      endDate: query.endDate || undefined,
      minAmount: query.minAmount || undefined,
      maxAmount: query.maxAmount || undefined,
      view: query.view === 'active' ? undefined : query.view,
      sortBy: query.sortBy,
      sortDir: query.sortDir,
      pageSize: query.pageSize,
      page: query.page,
      ...patch,
    };
    if (resetPage) merged.page = undefined;
    if (merged.page === 1) merged.page = undefined;
    return merged;
  };

  const navigate = (params: Record<string, string | number | undefined>) => {
    startTransition(() => {
      router.push(buildUrl('/transactions', params));
    });
  };

  const updateFilter = (patch: Record<string, string | number | undefined>) => navigate(paramsFor(patch));

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed === lastCommittedSearch.current) return;
    lastCommittedSearch.current = trimmed;
    navigate(paramsFor({ q: trimmed || undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const toggleSort = (field: SortField) => {
    const nextDir = query.sortBy === field && query.sortDir === 'asc' ? 'desc' : 'asc';
    updateFilter({ sortBy: field, sortDir: nextDir });
  };

  const applyRangeFilters = () => {
    if (startDate && endDate && startDate > endDate) {
      toast.error('End date cannot be before start date.');
      return;
    }
    if (minAmount && maxAmount) {
      const parse = (v: string) => Number(v.replace(/,/g, ''));
      const min = parse(minAmount);
      const max = parse(maxAmount);
      if (!Number.isNaN(min) && !Number.isNaN(max) && min > max) {
        toast.error('Maximum amount cannot be less than minimum amount.');
        return;
      }
    }
    updateFilter({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      minAmount: minAmount.trim() || undefined,
      maxAmount: maxAmount.trim() || undefined,
    });
  };

  const hasFilters =
    query.q.trim() !== '' ||
    query.partyId !== 'ALL' ||
    query.type !== 'ALL' ||
    query.paymentMethod !== 'ALL' ||
    Boolean(query.startDate) ||
    Boolean(query.endDate) ||
    Boolean(query.minAmount) ||
    Boolean(query.maxAmount);

  const clearFilters = () => {
    setSearch('');
    lastCommittedSearch.current = '';
    setParty(null);
    setStartDate('');
    setEndDate('');
    setMinAmount('');
    setMaxAmount('');
    navigate({
      view: query.view === 'active' ? undefined : query.view,
      sortBy: query.sortBy,
      sortDir: query.sortDir,
      pageSize: query.pageSize,
    });
  };

  const exportType = query.type === 'DEBIT' ? 'debit' : query.type === 'CREDIT' ? 'credit' : 'transactions';
  const exportParams = { type: exportType, ...filterQueryParams(query) };
  const pdfHref = buildUrl('/api/reports/export', { ...exportParams, format: 'pdf' });
  const excelHref = buildUrl('/api/reports/export', { ...exportParams, format: 'xlsx' });
  const printParams = { ...exportParams, autoprint: 1 };
  const printHref = buildUrl('/print/reports', printParams);
  const newDebitHref = buildUrl('/transactions/new', {
    type: 'DEBIT',
    partyId: query.partyId === 'ALL' ? undefined : query.partyId,
  });
  const newCreditHref = buildUrl('/transactions/new', {
    type: 'CREDIT',
    partyId: query.partyId === 'ALL' ? undefined : query.partyId,
  });

  const executeAction = async () => {
    if (!action) return;
    setActing(true);
    const { type, txn } = action;
    try {
      if (type === 'delete') {
        const res = await apiFetch<TransactionDTO>(`/api/transactions/${txn.id}`, { method: 'DELETE' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Transaction ${txn.transactionNumber} deleted. It is excluded from all balances and reports.`);
      } else {
        const res = await apiFetch<TransactionDTO>(`/api/transactions/${txn.id}/restore`, { method: 'POST' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Transaction ${txn.transactionNumber} restored.`);
      }
      setAction(null);
      router.refresh();
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Transaction view">
              {VIEWS.map((v) => (
                <Button
                  key={v.value}
                  type="button"
                  role="tab"
                  aria-selected={query.view === v.value}
                  size="sm"
                  variant={query.view === v.value ? 'default' : 'outline'}
                  onClick={() => updateFilter({ view: v.value === 'active' ? undefined : v.value })}
                  className="h-8"
                >
                  {v.label}
                </Button>
              ))}
              {pending && <Loader2 className="ml-1 size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
            </div>
            {query.view === 'active' ? (
              <div className="flex flex-wrap items-center gap-2">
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
                  <Link href={printHref} target="_blank">
                    <Printer className="size-3.5" /> Print
                  </Link>
                </Button>
              </div>
            ) : (
              <span className="text-xs">Switch to Active for financial exports.</span>
            )}
          </div>

          <div className="grid gap-3 border-t pt-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="relative sm:col-span-2 xl:col-span-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search no., party, description, reference…"
                aria-label="Search transactions"
                className="h-9 pl-8"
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
            <div className="sm:col-span-1">
              <PartyCombobox
                value={party?.id ?? ''}
                selected={party}
                includeArchived
                clearable
                placeholder="All parties"
                onChange={(next) => {
                  setParty(next);
                  updateFilter({ partyId: next?.id });
                }}
              />
            </div>
            <Select value={query.type} onValueChange={(v) => updateFilter({ type: v === 'ALL' ? undefined : v })}>
              <SelectTrigger className="h-9 w-full" aria-label="Filter by transaction type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Types (Debit &amp; Credit)</SelectItem>
                <SelectItem value="DEBIT">Debit Only</SelectItem>
                <SelectItem value="CREDIT">Credit Only</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={query.paymentMethod}
              onValueChange={(v) => updateFilter({ paymentMethod: v === 'ALL' ? undefined : v })}
            >
              <SelectTrigger className="h-9 w-full" aria-label="Filter by payment method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Payment Methods</SelectItem>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid items-end gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2 xl:grid-cols-5">
            <div className="space-y-1">
              <Label htmlFor="txn-filter-start" className="text-xs">
                Start Date
              </Label>
              <Input
                id="txn-filter-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8 bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="txn-filter-end" className="text-xs">
                End Date
              </Label>
              <Input
                id="txn-filter-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-8 bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="txn-filter-min" className="text-xs">
                Min Amount
              </Label>
              <Input
                id="txn-filter-min"
                inputMode="decimal"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder="0.00"
                className="h-8 bg-background"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="txn-filter-max" className="text-xs">
                Max Amount
              </Label>
              <Input
                id="txn-filter-max"
                inputMode="decimal"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                placeholder="0.00"
                className="h-8 bg-background"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" onClick={applyRangeFilters} disabled={pending} className="h-8">
                Apply Filters
              </Button>
              {hasFilters && (
                <Button type="button" size="sm" variant="ghost" onClick={clearFilters} className="h-8">
                  <FilterX className="size-3.5" /> Clear
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-muted-foreground">
                <span className="font-semibold text-foreground">{result.totals.count}</span>{' '}
                {result.totals.count === 1 ? 'transaction' : 'transactions'} matching filters
              </span>
              <span className="text-muted-foreground">
                Debit:{' '}
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {currencySymbol} {formatMinor(BigInt(result.totals.debitMinor))}
                </span>
              </span>
              <span className="text-muted-foreground">
                Credit:{' '}
                <span className="font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                  {currencySymbol} {formatMinor(BigInt(result.totals.creditMinor))}
                </span>
              </span>
              {hasFilters && (
                <Badge variant="secondary" className="text-[10px]">
                  Filtered
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <span>Rows per page</span>
              <Select value={String(query.pageSize)} onValueChange={(v) => updateFilter({ pageSize: v })}>
                <SelectTrigger className="h-8 w-[72px]" aria-label="Rows per page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardContent className="p-0">
          {result.items.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={ReceiptText}
                title={
                  hasFilters
                    ? 'No transactions match your filters'
                    : query.view === 'deleted'
                      ? 'No deleted transactions'
                      : 'No transactions yet'
                }
                description={
                  hasFilters
                    ? 'Try adjusting or clearing the filters to see more transactions.'
                    : query.view === 'deleted'
                      ? 'Soft-deleted transactions appear here and can be restored.'
                      : 'Record your first debit or credit entry to start building the ledger.'
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" onClick={clearFilters}>
                      Clear Filters
                    </Button>
                  ) : query.view !== 'deleted' ? (
                    <>
                      <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700">
                        <Link href={newDebitHref}>
                          <ArrowDownCircle className="size-4" /> Add Debit Entry
                        </Link>
                      </Button>
                      <Button asChild size="sm" className="bg-rose-600 hover:bg-rose-700">
                        <Link href={newCreditHref}>
                          <ArrowUpCircle className="size-4" /> Add Credit Entry
                        </Link>
                      </Button>
                    </>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div data-slot="table-container" className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {SORTABLE.map((col) => {
                      const active = query.sortBy === col.field;
                      const Icon = active ? (query.sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                      return (
                        <TableHead key={col.field} className="whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort(col.field)}
                            className={cn(
                              'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors hover:text-foreground',
                              active && 'text-foreground',
                            )}
                            aria-label={`Sort by ${col.label}`}
                          >
                            {col.label}
                            <Icon className={cn('size-3.5', !active && 'opacity-40')} />
                          </button>
                        </TableHead>
                      );
                    })}
                    <TableHead className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide">
                      Type
                    </TableHead>
                    <TableHead className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide">
                      Description
                    </TableHead>
                    <TableHead className="whitespace-nowrap text-xs font-semibold uppercase tracking-wide">
                      Method
                    </TableHead>
                    <TableHead
                      className={cn('whitespace-nowrap text-right text-xs font-semibold uppercase tracking-wide')}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort('amount')}
                        className={cn(
                          'inline-flex flex-row-reverse items-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors hover:text-foreground',
                          query.sortBy === 'amount' && 'text-foreground',
                        )}
                        aria-label="Sort by amount"
                      >
                        Amount
                        {query.sortBy === 'amount' ? (
                          query.sortDir === 'asc' ? (
                            <ArrowUp className="size-3.5" />
                          ) : (
                            <ArrowDown className="size-3.5" />
                          )
                        ) : (
                          <ArrowUpDown className="size-3.5 opacity-40" />
                        )}
                      </button>
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold uppercase tracking-wide">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.items.map((txn) => {
                    const isDeleted = txn.deletedAt !== null;
                    return (
                      <TableRow key={txn.id} className={cn(isDeleted && 'bg-muted/40 text-muted-foreground')}>
                        <TableCell className="whitespace-nowrap text-xs tabular-nums">
                          {formatDateString(txn.transactionDate, dateFormat)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          <Link href={`/transactions/${txn.id}`} className="hover:text-primary hover:underline">
                            {txn.transactionNumber}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-[200px]">
                          <Link
                            href={`/parties/${txn.party.id}`}
                            className="truncate font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {txn.party.name}
                          </Link>
                          <p className="text-[11px] text-muted-foreground">
                            {txn.party.partyCode}
                            {txn.party.status === 'ARCHIVED' ? ' · Archived' : ''}
                          </p>
                        </TableCell>
                        <TableCell>
                          {txn.transactionType === 'DEBIT' ? (
                            <Badge className="border-transparent bg-emerald-100 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300">
                              Debit
                            </Badge>
                          ) : (
                            <Badge className="border-transparent bg-rose-100 text-[10px] font-semibold text-rose-800 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300">
                              Credit
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="max-w-[260px]">
                          <p className={cn('truncate', isDeleted && 'line-through')} title={txn.description}>
                            {txn.description}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {txn.referenceNumber ? `Ref: ${txn.referenceNumber}` : ''}
                            {isDeleted && txn.deletedAt
                              ? ` · Deleted ${formatDateString(txn.deletedAt.slice(0, 10), dateFormat)}`
                              : ''}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {labelFor(PAYMENT_METHODS, txn.paymentMethod)}
                        </TableCell>
                        <TableCell
                          className={cn(
                            'whitespace-nowrap text-right font-semibold tabular-nums',
                            isDeleted
                              ? 'text-muted-foreground line-through'
                              : txn.transactionType === 'DEBIT'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400',
                          )}
                        >
                          {txn.transactionType === 'DEBIT' ? '+' : '−'} {currencySymbol}{' '}
                          {formatMinor(BigInt(txn.amountMinor))}
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${txn.transactionNumber}`}
                              >
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuLabel className="truncate">{txn.transactionNumber}</DropdownMenuLabel>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem asChild>
                                <Link href={`/transactions/${txn.id}`}>
                                  <Eye className="size-4" /> View Details
                                </Link>
                              </DropdownMenuItem>
                              {!isDeleted && (
                                <>
                                  <DropdownMenuItem asChild>
                                    <Link href={`/transactions/${txn.id}/edit`}>
                                      <Pencil className="size-4" /> Edit Transaction
                                    </Link>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem asChild>
                                    <Link href={`/transactions/${txn.id}/print`} target="_blank">
                                      <Printer className="size-4" /> Print Voucher
                                    </Link>
                                  </DropdownMenuItem>
                                </>
                              )}
                              <DropdownMenuItem asChild>
                                <Link href={`/ledger/${txn.partyId}`}>
                                  <BookOpen className="size-4" /> View Party Ledger
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {isDeleted ? (
                                <DropdownMenuItem onSelect={() => setAction({ type: 'restore', txn })}>
                                  <RotateCcw className="size-4" /> Restore Transaction
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => setAction({ type: 'delete', txn })}
                                >
                                  <Trash2 className="size-4" /> Delete Transaction
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {result.total > 0 && (
        <Pagination
          basePath="/transactions"
          params={paramsFor({}, false)}
          page={result.page}
          totalPages={result.totalPages}
          total={result.total}
          pageSize={result.pageSize}
        />
      )}

      <ConfirmDialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !acting) setAction(null);
        }}
        title={
          action?.type === 'delete'
            ? `Delete ${action.txn.transactionNumber}?`
            : `Restore ${action?.txn.transactionNumber ?? ''}?`
        }
        description={
          action?.type === 'delete'
            ? 'The transaction will be soft-deleted: it is kept in the database for audit purposes but excluded from every party balance, ledger, dashboard figure and report. You can restore it later from the Deleted view.'
            : 'The transaction will become active again and be included in all balances, ledgers and reports. If its date conflicts with the party’s opening balance date, restore will be blocked.'
        }
        confirmLabel={action?.type === 'delete' ? 'Delete Transaction' : 'Restore Transaction'}
        tone={action?.type === 'delete' ? 'destructive' : 'primary'}
        isPending={acting}
        onConfirm={executeAction}
      />
    </div>
  );
}
