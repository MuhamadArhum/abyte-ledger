'use client';
import { useTable } from '@tanstack/react-table';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Archive,
  ArchiveRestore,
  BookOpen,
  Eye,
  FileSpreadsheet,
  Loader2,
  MoreHorizontal,
  Pencil,
  PlusCircle,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ACCOUNT_TYPES, BALANCE_FILTERS, PARTY_STATUSES, PAGE_SIZE_OPTIONS, labelFor } from '@/constants';
import { apiFetch } from '@/lib/client';
import { formatDateString } from '@/lib/dates';
import { formatMinor } from '@/lib/money';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useSettings } from '@/hooks/use-settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { BalanceText } from '@/components/shared/money';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Pagination } from '@/components/shared/pagination';
import { buildUrl } from '@/components/shared/pagination';
import { cn } from '@/lib/utils';
import type { PartyDTO, PartyListResult } from '@/types';
import type { PartyListQuery } from '@/validations/party';

type SortField = PartyListQuery['sortBy'];

const COLUMNS: Array<{ field: SortField; label: string; className?: string; align?: 'left' | 'right' | 'center' }> = [
  { field: 'partyCode', label: 'Party ID' },
  { field: 'name', label: 'Party Name' },
  { field: 'accountType', label: 'Account Type' },
  { field: 'phone', label: 'Phone' },
  { field: 'totalDebit', label: 'Total Debit', align: 'right' },
  { field: 'totalCredit', label: 'Total Credit', align: 'right' },
  { field: 'balance', label: 'Current Balance', align: 'right' },
  { field: 'status', label: 'Status', align: 'center' },
];

type PendingAction = { type: 'archive' | 'restore' | 'delete'; party: PartyDTO } | null;

export function PartiesTable({ result, query }: { result: PartyListResult; query: PartyListQuery }) {
  const table = useTable({
    features: {},
    data: result.items,
    columns: COLUMNS.map(({ field }) => ({ accessorKey: field })),
    getRowId: (row) => row.id,
  });
  const router = useRouter();
  const { dateFormat } = useSettings();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(query.q);
  const debouncedSearch = useDebouncedValue(search, 350);
  const lastCommittedSearch = useRef(query.q);
  const [action, setAction] = useState<PendingAction>(null);
  const [acting, setActing] = useState(false);

  useEffect(() => {
    setSearch(query.q);
    lastCommittedSearch.current = query.q;
  }, [query.q]);

  const buildParams = (patch: Record<string, string | number | undefined>, resetPage = true) => {
    const merged: Record<string, string | number | undefined> = {
      q: query.q,
      accountType: query.accountType === 'ALL' ? undefined : query.accountType,
      status: query.status === 'ALL' ? undefined : query.status,
      balance: query.balance === 'ALL' ? undefined : query.balance,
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
      router.push(buildUrl('/parties', params));
    });
  };

  const updateFilter = (patch: Record<string, string | number | undefined>) => navigate(buildParams(patch));

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    if (trimmed === lastCommittedSearch.current) return;
    lastCommittedSearch.current = trimmed;
    navigate(buildParams({ q: trimmed || undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const toggleSort = (field: SortField) => {
    const nextDir = query.sortBy === field && query.sortDir === 'asc' ? 'desc' : 'asc';
    updateFilter({ sortBy: field, sortDir: nextDir });
  };

  const hasFilters =
    query.q.trim() !== '' || query.accountType !== 'ALL' || query.status !== 'ALL' || query.balance !== 'ALL';

  const clearFilters = () => {
    setSearch('');
    lastCommittedSearch.current = '';
    navigate({ sortBy: query.sortBy, sortDir: query.sortDir, pageSize: query.pageSize });
  };

  const exportHref = useMemo(
    () =>
      buildUrl('/api/reports/export', {
        type: 'parties',
        format: 'xlsx',
        accountType: query.accountType === 'ALL' ? undefined : query.accountType,
        partyStatus: query.status === 'ALL' ? undefined : query.status,
        balanceType: query.balance === 'ALL' ? undefined : query.balance,
      }),
    [query.accountType, query.status, query.balance],
  );

  const executeAction = async () => {
    if (!action) return;
    setActing(true);
    const { type, party } = action;
    try {
      if (type === 'delete') {
        const res = await apiFetch<{ deleted: boolean }>(`/api/parties/${party.id}`, { method: 'DELETE' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(`Party ${party.partyCode} deleted.`);
      } else {
        const res = await apiFetch<PartyDTO>(`/api/parties/${party.id}/${type}`, { method: 'POST' });
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        toast.success(
          type === 'archive'
            ? `Party ${party.partyCode} archived. Its history is preserved.`
            : `Party ${party.partyCode} restored to active.`,
        );
      }
      setAction(null);
      router.refresh();
    } finally {
      setActing(false);
    }
  };

  const confirmCopy = useMemo(() => {
    if (!action) return { title: '', description: '' };
    if (action.type === 'delete') {
      return {
        title: `Delete ${action.party.name}?`,
        description: `Party ${action.party.partyCode} will be permanently removed. Parties with any transactions (including deleted ones) or a non-zero opening balance cannot be deleted — archive them instead. This cannot be undone.`,
      };
    }
    if (action.type === 'archive') {
      return {
        title: `Archive ${action.party.name}?`,
        description: `Party ${action.party.partyCode} will be archived. It cannot receive new transactions, but its full history and balances remain included in reports and ledger totals. You can restore it at any time.`,
      };
    }
    return {
      title: `Restore ${action.party.name}?`,
      description: `Party ${action.party.partyCode} will become active again and can receive new transactions.`,
    };
  }, [action]);

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, party ID or phone…"
                aria-label="Search parties"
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
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={query.accountType}
                onValueChange={(v) => updateFilter({ accountType: v === 'ALL' ? undefined : v })}
              >
                <SelectTrigger className="h-9 w-[150px]" aria-label="Filter by account type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Account Types</SelectItem>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={query.status} onValueChange={(v) => updateFilter({ status: v === 'ALL' ? undefined : v })}>
                <SelectTrigger className="h-9 w-[135px]" aria-label="Filter by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  {PARTY_STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={query.balance}
                onValueChange={(v) => updateFilter({ balance: v === 'ALL' ? undefined : v })}
              >
                <SelectTrigger className="h-9 w-[165px]" aria-label="Filter by balance">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BALANCE_FILTERS.map((b) => (
                    <SelectItem key={b.value} value={b.value}>
                      {b.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasFilters && (
                <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                  <X className="size-3.5" /> Clear
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 border-t pt-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="h-8">
                <a href={exportHref} download>
                  <FileSpreadsheet className="size-3.5" /> Export Parties (Excel)
                </a>
              </Button>
              {pending && (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" /> Updating…
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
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
                icon={Users}
                title={hasFilters ? 'No parties match your filters' : 'No parties yet'}
                description={
                  hasFilters
                    ? 'Try a different search term or clear the filters to see all parties.'
                    : 'Add your first party to start recording debit and credit transactions.'
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" onClick={clearFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <Button asChild>
                      <Link href="/parties/new">
                        <UserPlus className="size-4" /> Add New Party
                      </Link>
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <div data-slot="table-container" className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sr.</TableHead>
                    {COLUMNS.map((col) => {
                      const active = query.sortBy === col.field;
                      const Icon = active ? (query.sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
                      return (
                        <TableHead
                          key={col.field}
                          className={cn(col.align === 'right' && 'text-right', col.align === 'center' && 'text-center')}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSort(col.field)}
                            className={cn(
                              'inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors hover:text-foreground',
                              active && 'text-foreground',
                              col.align === 'right' && 'flex-row-reverse',
                            )}
                            aria-label={`Sort by ${col.label}`}
                          >
                            {col.label}
                            <Icon className={cn('size-3.5', !active && 'opacity-40')} />
                          </button>
                        </TableHead>
                      );
                    })}
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.map(({ original: party, index }) => (
                    <TableRow key={party.id} className={cn(party.status === 'ARCHIVED' && 'bg-muted/30')}>
                      <TableCell>{(result.page - 1) * result.pageSize + index + 1}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">{party.partyCode}</TableCell>
                      <TableCell>
                        <Link
                          href={`/parties/${party.id}`}
                          className="font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {party.name}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {party.transactionCount} {party.transactionCount === 1 ? 'transaction' : 'transactions'}
                          {party.openingBalanceDate
                            ? ` · Opening ${formatDateString(party.openingBalanceDate, dateFormat)}`
                            : ''}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        {labelFor(ACCOUNT_TYPES, party.accountType)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{party.phone ?? '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMinor(BigInt(party.totalDebitMinor))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-rose-700 dark:text-rose-400">
                        {formatMinor(BigInt(party.totalCreditMinor))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <BalanceText
                          minor={party.balanceMinor}
                          showCurrency={false}
                          short
                          className="justify-end text-xs"
                        />
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant={party.status === 'ACTIVE' ? 'secondary' : 'outline'}
                          className={cn(
                            'text-[10px]',
                            party.status === 'ARCHIVED' && 'border-amber-300 text-amber-800 dark:text-amber-300',
                          )}
                        >
                          {labelFor(PARTY_STATUSES, party.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${party.name}`}>
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuLabel className="max-w-[200px] truncate">{party.name}</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                              <Link href={`/parties/${party.id}`}>
                                <Eye className="size-4" /> View Details
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/parties/${party.id}/edit`}>
                                <Pencil className="size-4" /> Edit Party
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/ledger/${party.id}`}>
                                <BookOpen className="size-4" /> View Ledger
                              </Link>
                            </DropdownMenuItem>
                            {party.status === 'ACTIVE' && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem asChild>
                                  <Link href={`/transactions/new?type=DEBIT&partyId=${party.id}`}>
                                    <PlusCircle className="size-4 text-emerald-600" /> Add Debit Entry
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem asChild>
                                  <Link href={`/transactions/new?type=CREDIT&partyId=${party.id}`}>
                                    <PlusCircle className="size-4 text-rose-600" /> Add Credit Entry
                                  </Link>
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuSeparator />
                            {party.status === 'ACTIVE' ? (
                              <DropdownMenuItem onSelect={() => setAction({ type: 'archive', party })}>
                                <Archive className="size-4" /> Archive Party
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onSelect={() => setAction({ type: 'restore', party })}>
                                <ArchiveRestore className="size-4" /> Restore Party
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => setAction({ type: 'delete', party })}
                            >
                              <Trash2 className="size-4" /> Delete Party
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {result.total > 0 && (
        <Pagination
          basePath="/parties"
          params={buildParams({}, false)}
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
        title={confirmCopy.title}
        description={confirmCopy.description}
        confirmLabel={
          action?.type === 'delete' ? 'Delete Party' : action?.type === 'archive' ? 'Archive Party' : 'Restore Party'
        }
        tone={action?.type === 'delete' ? 'destructive' : 'primary'}
        isPending={acting}
        onConfirm={executeAction}
      />
    </div>
  );
}
