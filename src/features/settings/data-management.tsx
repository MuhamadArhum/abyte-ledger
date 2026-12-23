'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  HardDrive,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { MAX_BACKUP_BYTES } from '@/constants';
import { apiFetch } from '@/lib/client';
import { formatDateString, formatDateTime } from '@/lib/dates';
import { useSettings } from '@/hooks/use-settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import type { DatabaseInfoDTO } from '@/types';

type RestoreSummary = {
  parties: number;
  transactions: number;
  deletedTransactions: number;
  changeHistory: number;
  sequences: number;
  safetyBackupFile: string;
  integrityOk: boolean;
};

type BackupPreview = {
  fileName: string;
  sizeBytes: number;
  createdAt: string | null;
  parties: number;
  transactions: number;
  deletedTransactions: number;
  archivedParties: number;
  changeHistory: number;
  settings: { companyName?: string; currency?: string; currencySymbol?: string } | null;
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseBackupPreview(text: string, fileName: string, sizeBytes: number): { ok: true; preview: BackupPreview } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The selected file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The selected file is not an Abyte Ledger backup.' };
  }
  const root = parsed as Record<string, unknown>;
  if (root.format !== 'abyte-ledger-backup') {
    return { ok: false, error: 'Unrecognised backup file format. Select a JSON backup exported from Abyte Ledger.' };
  }
  const data = root.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'The backup file does not contain a data section.' };
  }
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.parties) || !Array.isArray(d.transactions)) {
    return { ok: false, error: 'The backup file is missing parties or transactions.' };
  }
  const parties = d.parties as Array<Record<string, unknown>>;
  const transactions = d.transactions as Array<Record<string, unknown>>;
  const history = Array.isArray(d.changeHistory) ? (d.changeHistory as unknown[]) : [];
  const settingsRaw = d.settings && typeof d.settings === 'object' && !Array.isArray(d.settings) ? (d.settings as Record<string, unknown>) : null;
  return {
    ok: true,
    preview: {
      fileName,
      sizeBytes,
      createdAt: typeof root.createdAt === 'string' && !Number.isNaN(Date.parse(root.createdAt)) ? root.createdAt : null,
      parties: parties.length,
      transactions: transactions.length,
      deletedTransactions: transactions.filter((t) => t && typeof t === 'object' && t.deletedAt != null).length,
      archivedParties: parties.filter((p) => p && typeof p === 'object' && p.status === 'ARCHIVED').length,
      changeHistory: history.length,
      settings: settingsRaw
        ? {
            companyName: typeof settingsRaw.companyName === 'string' ? settingsRaw.companyName : undefined,
            currency: typeof settingsRaw.currency === 'string' ? settingsRaw.currency : undefined,
            currencySymbol: typeof settingsRaw.currencySymbol === 'string' ? settingsRaw.currencySymbol : undefined,
          }
        : null,
    },
  };
}

export function DataManagement({ databaseInfo }: { databaseInfo: DatabaseInfoDTO }) {
  const router = useRouter();
  const { timezone, dateFormat } = useSettings();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileText, setFileText] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const resetSelection = () => {
    setFileText(null);
    setPreview(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onFileSelected = async (file: File | undefined) => {
    setFileError(null);
    setPreview(null);
    setFileText(null);
    setSummary(null);
    setRestoreError(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      const message = `Backup file is too large (${formatBytes(file.size)}). Maximum size is ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB.`;
      setFileError(message);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFileError('The selected file could not be read.');
      return;
    }
    const result = parseBackupPreview(text, file.name, file.size);
    if (!result.ok) {
      setFileError(result.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setFileText(text);
    setPreview(result.preview);
  };

  const restore = async () => {
    if (!fileText) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const res = await apiFetch<RestoreSummary>('/api/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: fileText,
      });
      if (!res.ok) {
        setConfirmOpen(false);
        setRestoreError(res.message);
        toast.error(res.message);
        return;
      }
      setConfirmOpen(false);
      setSummary(res.data);
      setFileText(null);
      setPreview(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      toast.success('Backup restored successfully. All figures have been recalculated.');
      router.refresh();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="size-4 text-primary" /> Export &amp; Backup
            </CardTitle>
            <CardDescription>
              Download your data for safekeeping or use in other tools. JSON backups include every table and can be restored
              in full; Excel exports are read-only reports.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild variant="outline" className="h-auto justify-start gap-2 py-2.5">
                <a href="/api/backup?type=json" download>
                  <FileJson className="size-4 shrink-0 text-primary" />
                  <span className="flex flex-col items-start text-left">
                    <span className="text-sm font-medium">JSON Backup</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Complete, restorable backup</span>
                  </span>
                </a>
              </Button>
              <Button asChild variant="outline" className="h-auto justify-start gap-2 py-2.5">
                <a href="/api/backup?type=db" download>
                  <FileArchive className="size-4 shrink-0 text-primary" />
                  <span className="flex flex-col items-start text-left">
                    <span className="text-sm font-medium">SQLite Database File</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Consistent snapshot for archiving</span>
                  </span>
                </a>
              </Button>
              <Button asChild variant="outline" className="h-auto justify-start gap-2 py-2.5">
                <a href="/api/reports/export?type=transactions&format=xlsx" download>
                  <FileSpreadsheet className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className="flex flex-col items-start text-left">
                    <span className="text-sm font-medium">All Transactions (Excel)</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Every valid transaction</span>
                  </span>
                </a>
              </Button>
              <Button asChild variant="outline" className="h-auto justify-start gap-2 py-2.5">
                <a href="/api/reports/export?type=parties&format=xlsx" download>
                  <FileSpreadsheet className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className="flex flex-col items-start text-left">
                    <span className="text-sm font-medium">All Parties (Excel)</span>
                    <span className="text-[11px] font-normal text-muted-foreground">Balances and totals</span>
                  </span>
                </a>
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              The JSON backup contains settings (including the logo), parties, transactions (including soft-deleted entries),
              change history and sequence counters. Exporting a backup or report is recorded in the change history. Store
              backups outside the application folder.
            </p>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <RotateCcw className="size-4 text-primary" /> Restore From JSON Backup
            </CardTitle>
            <CardDescription>
              Replace all current parties, transactions, settings and history with the contents of a JSON backup exported from
              this application.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {restoreError && (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertTitle>Restore failed</AlertTitle>
                <AlertDescription>{restoreError}</AlertDescription>
              </Alert>
            )}

            {summary && (
              <Alert className="border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="size-4" />
                <AlertTitle>Backup restored successfully</AlertTitle>
                <AlertDescription className="space-y-1 text-emerald-900/90 dark:text-emerald-200/90">
                  <p>
                    {summary.parties} parties, {summary.transactions} transactions ({summary.deletedTransactions} deleted),{' '}
                    {summary.changeHistory} change history entries and {summary.sequences} sequence counters were imported.
                  </p>
                  <p className="text-xs">
                    A safety backup of the previous database was saved to{' '}
                    <span className="break-all font-mono">{summary.safetyBackupFile}</span>.
                  </p>
                </AlertDescription>
              </Alert>
            )}

            <div className="rounded-lg border border-dashed p-4">
              <input
                ref={fileInputRef}
                id="backup-file-input"
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => onFileSelected(e.target.files?.[0])}
                disabled={restoring}
              />
              <div className="flex flex-col items-center gap-2 text-center">
                <Upload className="size-6 text-muted-foreground" />
                <p className="text-sm font-medium">Select a JSON backup file</p>
                <p className="text-xs text-muted-foreground">Maximum 25 MB. Nothing is changed until you confirm.</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={restoring}
                  >
                    <Upload className="size-4" /> Choose Backup File
                  </Button>
                  {(preview || fileError) && (
                    <Button type="button" variant="ghost" size="sm" onClick={resetSelection} disabled={restoring}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {fileError && (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertTitle>Cannot use this file</AlertTitle>
                <AlertDescription>{fileError}</AlertDescription>
              </Alert>
            )}

            {preview && (
              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{preview.fileName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatBytes(preview.sizeBytes)}
                      {preview.createdAt
                        ? ` · exported ${formatDateTime(preview.createdAt, timezone, dateFormat)}`
                        : ''}
                    </p>
                  </div>
                  <Badge variant="secondary" className="text-[10px]">
                    Valid backup
                  </Badge>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-md border bg-background px-2.5 py-1.5">
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Parties</dt>
                    <dd className="font-semibold tabular-nums">
                      {preview.parties}
                      {preview.archivedParties > 0 ? (
                        <span className="font-normal text-muted-foreground"> ({preview.archivedParties} archived)</span>
                      ) : null}
                    </dd>
                  </div>
                  <div className="rounded-md border bg-background px-2.5 py-1.5">
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Transactions</dt>
                    <dd className="font-semibold tabular-nums">
                      {preview.transactions}
                      {preview.deletedTransactions > 0 ? (
                        <span className="font-normal text-muted-foreground"> ({preview.deletedTransactions} deleted)</span>
                      ) : null}
                    </dd>
                  </div>
                  <div className="rounded-md border bg-background px-2.5 py-1.5">
                    <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">History Entries</dt>
                    <dd className="font-semibold tabular-nums">{preview.changeHistory}</dd>
                  </div>
                </dl>
                {preview.settings?.companyName && (
                  <p className="text-[11px] text-muted-foreground">
                    Settings in backup: {preview.settings.companyName}
                    {preview.settings.currency ? ` · ${preview.settings.currency}` : ''}
                    {preview.settings.currencySymbol ? ` (${preview.settings.currencySymbol})` : ''}
                  </p>
                )}
                <p className="flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  Restoring replaces the entire current database. A safety JSON backup of the current data is created
                  automatically before anything is changed.
                </p>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    className="bg-rose-600 hover:bg-rose-700"
                    onClick={() => setConfirmOpen(true)}
                    disabled={restoring}
                  >
                    <RotateCcw className="size-4" /> Restore This Backup
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Database className="size-4 text-primary" /> Database Information
          </CardTitle>
          <CardDescription>
            Local SQLite database health and record counts. All financial values are stored as integer minor units (paisa).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <HardDrive className="size-3.5" /> Database File
              </p>
              <p className="mt-1 break-all font-mono text-xs font-semibold">{databaseInfo.fileName}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {formatBytes(databaseInfo.totalBytes)} total (WAL {formatBytes(databaseInfo.walBytes)})
              </p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <ShieldCheck className="size-3.5" /> Integrity
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <Badge variant={databaseInfo.integrityOk ? 'secondary' : 'destructive'} className="text-[10px]">
                  {databaseInfo.integrityOk ? 'OK' : 'Check Failed'}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {databaseInfo.journalMode}
                </Badge>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Foreign keys {databaseInfo.foreignKeys ? 'enabled' : 'disabled'} · busy timeout {databaseInfo.busyTimeoutMs} ms
              </p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Records</p>
              <p className="mt-1 text-xs font-medium">
                {databaseInfo.counts.parties} parties ({databaseInfo.counts.activeParties} active,{' '}
                {databaseInfo.counts.archivedParties} archived)
              </p>
              <p className="mt-0.5 text-xs font-medium">
                {databaseInfo.counts.transactions} transactions ({databaseInfo.counts.deletedTransactions} deleted)
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {databaseInfo.counts.changeHistory} change history entries
              </p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Schema &amp; Sequences</p>
              <p className="mt-1 break-all font-mono text-[11px]">{databaseInfo.schemaVersion ?? 'No migration applied'}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {databaseInfo.sequences.length > 0
                  ? databaseInfo.sequences.map((s) => `${s.name}: ${s.currentValue}`).join(' · ')
                  : 'No sequences initialised yet'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Checked {formatDateString(databaseInfo.serverTime.slice(0, 10), dateFormat)}
              </p>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            The database file lives in the <span className="font-mono">data/</span> folder, outside the public web root. It is
            never exposed for direct download; backups are generated on the server. There is no reset endpoint — use a JSON
            backup restore to replace data.
          </p>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!restoring) setConfirmOpen(open);
        }}
        title="Replace all data with this backup?"
        description={
          preview ? (
            <span className="block space-y-2">
              <span className="block">
                This will permanently replace <span className="font-semibold text-foreground">all</span> current parties,
                transactions, settings (including the logo), change history and sequences with the contents of{' '}
                <span className="break-all font-mono text-xs">{preview.fileName}</span>:
              </span>
              <span className="block rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-xs">
                {preview.parties} parties · {preview.transactions} transactions ({preview.deletedTransactions} deleted) ·{' '}
                {preview.changeHistory} history entries
              </span>
              <span className="block">
                A safety backup of the current database is saved to the <span className="font-mono">backups/</span> folder
                before the restore. This action cannot be undone from the app once completed unless you restore that safety
                backup.
              </span>
            </span>
          ) : (
            'All current data will be replaced.'
          )
        }
        confirmLabel={restoring ? 'Restoring…' : 'Replace All Data'}
        tone="destructive"
        isPending={restoring}
        onConfirm={restore}
      />
    </div>
  );
}
