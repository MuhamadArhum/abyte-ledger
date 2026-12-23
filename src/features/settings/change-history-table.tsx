'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  History,
  Import,
  Loader2,
  PlusCircle,
  RefreshCw,
  Settings2,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { apiFetch } from '@/lib/client';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ChangeHistoryDTO, ChangeHistoryListResult } from '@/types';

const ENTITY_OPTIONS = [
  { value: 'ALL', label: 'All Entity Types' },
  { value: 'PARTY', label: 'Party' },
  { value: 'TRANSACTION', label: 'Transaction' },
  { value: 'SETTINGS', label: 'Settings' },
  { value: 'BACKUP', label: 'Backup' },
] as const;

const ACTION_LABELS: Record<string, string> = {
  CREATE: 'Created',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
  RESTORE: 'Restored',
  ARCHIVE: 'Archived',
  UNARCHIVE: 'Restored',
  IMPORT: 'Imported',
  SETTINGS_UPDATE: 'Settings Updated',
};

function actionIcon(action: string) {
  switch (action) {
    case 'CREATE':
      return PlusCircle;
    case 'UPDATE':
      return Settings2;
    case 'DELETE':
      return Trash2;
    case 'RESTORE':
    case 'UNARCHIVE':
      return ArchiveRestore;
    case 'ARCHIVE':
      return Archive;
    case 'IMPORT':
      return Import;
    case 'SETTINGS_UPDATE':
      return Settings2;
    default:
      return History;
  }
}

function actionClass(action: string): string {
  switch (action) {
    case 'CREATE':
    case 'IMPORT':
      return 'border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
    case 'DELETE':
      return 'border-transparent bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300';
    case 'ARCHIVE':
      return 'border-transparent bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
    case 'UPDATE':
    case 'SETTINGS_UPDATE':
      return 'border-transparent bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300';
    default:
      return 'border-transparent bg-muted text-foreground';
  }
}

function prettyJson(raw: string | null): string {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function ChangeHistoryTable() {
  const { timezone, dateFormat } = useSettings();
  const [entityType, setEntityType] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<ChangeHistoryListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ChangeHistoryDTO | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ entityType, page: String(page), pageSize: '20' });
    const res = await apiFetch<ChangeHistoryListResult>(`/api/change-history?${params.toString()}`);
    if (!res.ok) {
      setError(res.message);
      setLoading(false);
      return;
    }
    setResult(res.data);
    if (res.data.page !== page && res.data.totalPages >= 1) {
      setPage(res.data.page);
    }
    setLoading(false);
  }, [entityType, page]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const changeEntity = (value: string) => {
    setEntityType(value);
    setPage(1);
  };

  const totalPages = result?.totalPages ?? 1;
  const rangeStart = result && result.total > 0 ? (result.page - 1) * result.pageSize + 1 : 0;
  const rangeEnd = result ? Math.min(result.total, result.page * result.pageSize) : 0;

  return (
    <Card className="shadow-none">
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4 text-primary" /> Change History
            </CardTitle>
            <CardDescription>
              Automatic audit trail of every create, update, delete, restore, archive, import and settings change. No user
              identity is recorded because this application has no login.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={entityType} onValueChange={changeEntity}>
              <SelectTrigger className="h-8 w-[170px] text-xs" aria-label="Filter history by entity type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENTITY_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setRefreshTick((t) => t + 1)}
              disabled={loading}
            >
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} /> Refresh
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <TriangleAlert className="size-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div data-slot="table-container" className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap text-xs">Date &amp; Time</TableHead>
                <TableHead className="whitespace-nowrap text-xs">Entity Type</TableHead>
                <TableHead className="whitespace-nowrap text-xs">Action</TableHead>
                <TableHead className="whitespace-nowrap text-xs">Record ID</TableHead>
                <TableHead className="whitespace-nowrap text-right text-xs">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && !result ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center">
                    <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
                    <p className="mt-2 text-xs text-muted-foreground">Loading change history…</p>
                  </TableCell>
                </TableRow>
              ) : !result || result.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center">
                    <Clock3 className="mx-auto size-5 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">No change history entries</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {entityType === 'ALL'
                        ? 'Changes to parties, transactions, settings and backups will be recorded here automatically.'
                        : 'No entries exist for the selected entity type.'}
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                result.items.map((entry) => {
                  const Icon = actionIcon(entry.action);
                  return (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">
                        {formatDateTime(entry.createdAt, timezone, dateFormat)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px]">
                          {entry.entityType}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge className={cn('gap-1 text-[10px]', actionClass(entry.action))}>
                          <Icon className="size-3" />
                          {ACTION_LABELS[entry.action] ?? entry.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate font-mono text-[11px] text-muted-foreground" title={entry.entityId}>
                        {entry.entityId}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => setSelected(entry)}>
                          <Eye className="size-3.5" /> View
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {result && result.total > 0
              ? `Showing ${rangeStart}–${rangeEnd} of ${result.total} ${result.total === 1 ? 'entry' : 'entries'}`
              : 'No entries to display'}
            {loading && result ? ' · updating…' : ''}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={loading || page <= 1}
            >
              <ChevronLeft className="size-3.5" /> Previous
            </Button>
            <span className="tabular-nums">
              Page {result?.page ?? page} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={loading || page >= totalPages}
            >
              Next <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
                  <Badge variant="outline" className="text-[10px]">
                    {selected.entityType}
                  </Badge>
                  <Badge className={cn('text-[10px]', actionClass(selected.action))}>
                    {ACTION_LABELS[selected.action] ?? selected.action}
                  </Badge>
                  <span className="font-mono text-sm">{selected.entityId}</span>
                </DialogTitle>
                <DialogDescription>
                  Recorded {formatDateTime(selected.createdAt, timezone, dateFormat)} ({timezone})
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Previous Data</p>
                  {selected.previousData ? (
                    <pre className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
                      {prettyJson(selected.previousData)}
                    </pre>
                  ) : (
                    <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                      No previous data (new record).
                    </p>
                  )}
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">New Data</p>
                  {selected.newData ? (
                    <pre className="max-h-56 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed">
                      {prettyJson(selected.newData)}
                    </pre>
                  ) : (
                    <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                      No new data (record removed or event has no payload).
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
