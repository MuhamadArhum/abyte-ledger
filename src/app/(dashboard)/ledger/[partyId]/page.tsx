import { privatePage } from '@/lib/company';
import { TransactionForm } from '@/features/transactions/transaction-form';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  CalendarRange,
  Eye,
  FileText,
  Info,
  Pencil,
  Phone,
  Mail,
  MapPin,
  Scale,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  ACCOUNT_TYPES,
  APP_NAME,
  DEVELOPER_NAME,
  LEDGER_PAGE_SIZE_OPTIONS,
  LEDGER_PRESETS,
  PARTY_STATUSES,
  PAYMENT_METHODS,
  TAGLINE,
  labelFor,
  type LedgerPreset,
} from '@/constants';
import { classifyBalance } from '@/lib/accounting';
import {
  describeRange,
  formatDateString,
  formatDateTime,
  getTodayInTimeZone,
  isValidDateString,
  resolvePresetRange,
  type DatePreset,
} from '@/lib/dates';
import { formatMinor } from '@/lib/money';
import { firstParam, type RawSearchParams } from '@/lib/search-params';
import { getParty } from '@/services/party.service';
import { getLedger } from '@/services/ledger.service';
import { getSettingsRecord } from '@/services/settings.service';

import { Pagination, buildUrl } from '@/components/shared/pagination';
import { BalanceText } from '@/components/shared/money';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LedgerControls } from '@/features/ledger/ledger-controls';

type Props = {
  params: Promise<{ partyId: string }>;
  searchParams: Promise<RawSearchParams>;
};

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { partyId } = await params;
  const party = await getParty(partyId);
  return { title: party ? `${party.name} · Ledger` : 'Party Not Found' };
}

async function PartyLedgerPage({ params, searchParams }: Props) {
  const { partyId } = await params;
  const sp = await searchParams;

  const [party, settings] = await Promise.all([getParty(partyId), getSettingsRecord()]);
  if (!party) notFound();

  const today = getTodayInTimeZone(settings.timezone);
  const dateFormat = settings.dateFormat;
  const symbol = settings.currencySymbol;

  const rawPreset = firstParam(sp, 'preset') ?? 'all';
  const preset = (LEDGER_PRESETS.some((p) => p.value === rawPreset) ? rawPreset : 'all') as LedgerPreset;
  const rawStart = (firstParam(sp, 'startDate') ?? '').trim();
  const rawEnd = (firstParam(sp, 'endDate') ?? '').trim();

  let startDate: string | null = null;
  let endDate: string | null = null;
  let rangeError: string | null = null;

  if (preset === 'custom') {
    if (!rawStart || !rawEnd) {
      rangeError = 'Select both a start date and an end date to apply a custom range. Showing all dates instead.';
    } else if (!isValidDateString(rawStart) || !isValidDateString(rawEnd)) {
      rangeError = 'Enter valid start and end dates. Showing all dates instead.';
    } else if (rawStart > rawEnd) {
      rangeError = 'End date cannot be before start date. Showing all dates instead.';
    } else {
      startDate = rawStart;
      endDate = rawEnd;
    }
  } else if (preset !== 'all') {
    const range = resolvePresetRange(preset as DatePreset, today, settings.financialYearStartMonth);
    startDate = range.startDate;
    endDate = range.endDate;
  }

  const q = (firstParam(sp, 'q') ?? '').trim().slice(0, 100);
  const pageParam = Number.parseInt(firstParam(sp, 'page') ?? '1', 10);
  const page = Number.isFinite(pageParam) && pageParam >= 1 ? pageParam : 1;
  const sizeParam = Number(firstParam(sp, 'pageSize') ?? '50');
  const pageSize = (LEDGER_PAGE_SIZE_OPTIONS as readonly number[]).includes(sizeParam) ? sizeParam : 50;

  const ledger = await getLedger({ partyId, startDate, endDate, search: q, page, pageSize });
  ledger.today = today;

  const rangeLabel = describeRange(startDate, endDate, dateFormat);
  const openingMinor = BigInt(ledger.openingBalanceMinor);
  const closingMinor = BigInt(ledger.closingBalanceMinor);
  const closingKind = classifyBalance(closingMinor);
  const generatedLabel = formatDateTime(ledger.generatedAt, settings.timezone, dateFormat);

  const paginationParams = {
    preset: preset === 'custom' ? 'custom' : preset === 'all' ? undefined : preset,
    startDate: preset === 'custom' ? rawStart || undefined : undefined,
    endDate: preset === 'custom' ? rawEnd || undefined : undefined,
    q: q || undefined,
    pageSize: pageSize === 50 ? undefined : pageSize,
  };

  const filteredBySearch = q.length > 0;
  const hasRows = ledger.rows.length > 0;

  return (
    <div className="ledger-view space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print-hide">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-100 text-lg font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-200">
            {party.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h1 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Party Ledger</h1>
            <div className="flex flex-wrap items-center gap-x-3">
              <h2 className="break-all text-xl font-bold tracking-tight sm:text-2xl">{party.name}</h2>
              <span className="text-xs text-muted-foreground">
                {party.partyCode} &middot; {labelFor(ACCOUNT_TYPES, party.accountType)}{' '}
                {party.phone && ' / ' + party.phone}
              </span>
              {party.status === 'ARCHIVED' && <Badge>Archived</Badge>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/ledger">
              <ArrowLeft className="size-4" /> All Ledgers
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`/parties/${party.id}`}>
              <Eye className="size-4" /> Party Details
            </Link>
          </Button>
        </div>
      </div>

      {party.status === 'ACTIVE' && (
        <TransactionForm key={party.id} mode="create" inline defaultDate={today} initialParty={party} />
      )}
      <LedgerControls
        party={ledger.party}
        partyBalanceMinor={party.balanceMinor}
        partyBalanceKind={party.balanceKind}
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        customStart={rawStart || (startDate ?? '')}
        customEnd={rawEnd || (endDate ?? '')}
        q={q}
        pageSize={pageSize}
        rangeError={rangeError}
      />

      <div className="print-area space-y-3">
        <header className="hidden print:flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="flex items-start gap-3">
            {settings.companyLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={settings.companyLogo}
                alt={`${settings.companyName} logo`}
                className="max-h-16 max-w-[140px] object-contain"
              />
            ) : null}
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">{settings.companyName}</h1>
              <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                {settings.address && <p>{settings.address}</p>}
                {settings.phone && <p>Phone: {settings.phone}</p>}
                {settings.email && <p>Email: {settings.email}</p>}
              </div>
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
              Party Ledger Statement
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-foreground sm:justify-end">
              <CalendarRange className="size-4 text-primary" /> {rangeLabel}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Generated: {generatedLabel}</p>
          </div>
        </header>

        <section className="hidden print:flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Party Account</p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-foreground">{ledger.party.name}</h2>
              <Badge variant="secondary" className="font-mono text-[11px]">
                {ledger.party.partyCode}
              </Badge>
              <Badge variant="outline" className="font-normal">
                {labelFor(ACCOUNT_TYPES, ledger.party.accountType)}
              </Badge>
              {ledger.party.status === 'ARCHIVED' && (
                <Badge variant="outline" className="border-amber-300 text-amber-800 dark:text-amber-300">
                  {labelFor(PARTY_STATUSES, ledger.party.status)}
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
              {ledger.party.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="size-3.5" /> {ledger.party.phone}
                </span>
              )}
              {ledger.party.email && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="size-3.5" /> {ledger.party.email}
                </span>
              )}
              {ledger.party.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" /> {ledger.party.address}
                </span>
              )}
              {!ledger.party.phone && !ledger.party.email && !ledger.party.address && (
                <span>No contact details recorded.</span>
              )}
            </div>
          </div>
          <div className="text-left text-[11px] text-muted-foreground sm:text-right">
            <p>
              Opening Balance Date:{' '}
              <span className="font-medium text-foreground">
                {ledger.party.openingBalanceDate ? formatDateString(ledger.party.openingBalanceDate, dateFormat) : '—'}
              </span>
            </p>
            <p>
              Valid transactions in period:{' '}
              <span className="font-medium text-foreground">{ledger.officialRowCount}</span>
            </p>
            <p>
              Currency: <span className="font-medium text-foreground">{symbol}</span>
            </p>
          </div>
        </section>

        <section aria-label="Ledger summary" className="ledger-totals grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-xl border bg-muted/20 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Wallet className="size-3.5" /> Opening Balance
            </p>
            <div className="mt-1.5">
              {openingMinor === 0n ? (
                <span className="text-base font-bold tabular-nums text-foreground">{formatMinor(0n)} Settled</span>
              ) : (
                <BalanceText minor={openingMinor} showCurrency={false} short className="text-base" />
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {startDate ? 'Carried into the selected period' : 'As recorded on the party account'}
            </p>
          </div>
          <div className="rounded-xl border bg-emerald-50/60 p-3 dark:bg-emerald-950/20">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
              <TrendingUp className="size-3.5" /> Total Debit
            </p>
            <p className="mt-1.5 text-base font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
              {symbol} {formatMinor(BigInt(ledger.totalDebitMinor))}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Increases receivable / reduces payable</p>
          </div>
          <div className="rounded-xl border bg-rose-50/60 p-3 dark:bg-rose-950/20">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-800 dark:text-rose-300">
              <TrendingDown className="size-3.5" /> Total Credit
            </p>
            <p className="mt-1.5 text-base font-bold tabular-nums text-rose-800 dark:text-rose-300">
              {symbol} {formatMinor(BigInt(ledger.totalCreditMinor))}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Increases payable / reduces receivable</p>
          </div>
          <div className="rounded-xl border bg-primary/5 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Scale className="size-3.5" /> Closing Balance
            </p>
            <div className="mt-1.5">
              <BalanceText minor={ledger.closingBalanceMinor} className="text-base" short />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {closingKind.label} as of{' '}
              {endDate ? formatDateString(endDate, dateFormat) : formatDateString(today, dateFormat)}
            </p>
          </div>
        </section>

        {filteredBySearch && (
          <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Search filter <span className="font-semibold">“{q}”</span> is applied to the rows below. Totals, opening
              and closing balances always reflect the official unfiltered ledger for the selected period.
            </span>
          </div>
        )}

        {ledger.officialRowCount > 0 &&
          ledger.page === 1 &&
          openingMinor !== 0n &&
          ledger.rows.some((r) => r.kind === 'OPENING') &&
          startDate && (
            <p className="text-[11px] text-muted-foreground">
              Note: The opening balance became effective inside the selected period and is shown as an opening row on
              its effective date. It is counted exactly once in the running and closing balances.
            </p>
          )}

        <div data-slot="table-container" className="ledger-history rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sr No</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Narration</TableHead>
                <TableHead className="whitespace-nowrap text-right">Debit</TableHead>
                <TableHead className="whitespace-nowrap text-right">Credit</TableHead>
                <TableHead className="whitespace-nowrap text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!hasRows && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center">
                    <div className="mx-auto flex max-w-md flex-col items-center gap-1.5">
                      <BookOpen className="size-5 text-muted-foreground" />
                      <p className="text-sm font-semibold text-foreground">
                        {filteredBySearch ? 'No ledger rows match your search' : 'No ledger entries for this period'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {filteredBySearch
                          ? 'Clear the search to see all rows, or try a different term.'
                          : 'Try a wider date range or record a transaction for this party.'}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
              {ledger.rows.map((row) =>
                row.kind === 'OPENING' ? (
                  <TableRow key={row.key} className="bg-muted/30">
                    <TableCell>{row.serial ?? '-'}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs tabular-nums">
                      {formatDateString(row.date, dateFormat)}
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold text-foreground">Opening Balance</span>
                      <span className="ml-2 text-[11px] text-muted-foreground">
                        {BigInt(row.balanceMinor) > 0n
                          ? 'Receivable (Dr)'
                          : BigInt(row.balanceMinor) < 0n
                            ? 'Payable (Cr)'
                            : 'Settled'}
                      </span>
                    </TableCell>
                    <TableCell />
                    <TableCell className="text-right text-muted-foreground">—</TableCell>
                    <TableCell className="text-right text-muted-foreground">—</TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <BalanceText
                        minor={row.balanceMinor}
                        showCurrency={false}
                        short
                        className="justify-end text-xs"
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={row.key}>
                    <TableCell>{row.serial ?? '-'}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs tabular-nums">
                      {formatDateString(row.date, dateFormat)}
                    </TableCell>
                    <TableCell className="relative min-w-48 max-w-[340px] pr-16">
                      <p className="whitespace-normal break-words font-medium text-foreground" title={row.description}>
                        {row.description}
                      </p>
                      <p className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                        <span>{row.transactionNumber}</span>
                        {row.reference && <span>Ref: {row.reference}</span>}
                        {row.paymentMethod && <span>{labelFor(PAYMENT_METHODS, row.paymentMethod)}</span>}
                      </p>
                      <div className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground print-hide">
                        {row.transactionId && (
                          <span className="inline-flex items-center gap-1">
                            <Button
                              asChild
                              variant="ghost"
                              size="icon-xs"
                              aria-label="View transaction"
                              title="View transaction"
                            >
                              <Link href={`/transactions/${row.transactionId}`}>
                                <Eye className="size-3.5" />
                              </Link>
                            </Button>
                            <Button
                              asChild
                              variant="ghost"
                              size="icon-xs"
                              aria-label="Edit transaction"
                              title="Edit transaction"
                            >
                              <Link href={`/transactions/${row.transactionId}/edit`}>
                                <Pencil className="size-3.5" />
                              </Link>
                            </Button>
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-64 whitespace-pre-wrap break-words text-muted-foreground">
                      {row.narration || '-'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      {BigInt(row.debitMinor) > 0n ? formatMinor(BigInt(row.debitMinor)) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-rose-700 dark:text-rose-400">
                      {BigInt(row.creditMinor) > 0n ? formatMinor(BigInt(row.creditMinor)) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <BalanceText
                        minor={row.balanceMinor}
                        showCurrency={false}
                        short
                        className="justify-end text-xs"
                      />
                    </TableCell>
                  </TableRow>
                ),
              )}
            </TableBody>
            {hasRows && (
              <TableFooter>
                <TableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
                  <TableCell colSpan={4} className="text-xs font-semibold uppercase tracking-wide">
                    Total — {rangeLabel}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums text-emerald-800 dark:text-emerald-300">
                    {formatMinor(BigInt(ledger.totalDebitMinor))}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums text-rose-800 dark:text-rose-300">
                    {formatMinor(BigInt(ledger.totalCreditMinor))}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <BalanceText
                      minor={ledger.closingBalanceMinor}
                      showCurrency={false}
                      short
                      className="justify-end text-xs"
                    />
                  </TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </div>

        <footer className="hidden print:flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px] text-muted-foreground">
          <span>
            <FileText className="mr-1 inline size-3.5" />
            Closing balance includes all valid (non-deleted) transactions up to{' '}
            {endDate ? formatDateString(endDate, dateFormat) : 'today'}. Receipt/payment entries are recorded directly
            on the party account.
          </span>
          <span>
            {APP_NAME} · Developed by {DEVELOPER_NAME} — {TAGLINE}
          </span>
        </footer>
      </div>

      {ledger.totalRows > 0 && (
        <Pagination
          basePath={`/ledger/${party.id}`}
          params={paginationParams}
          page={ledger.page}
          totalPages={ledger.totalPages}
          total={ledger.totalRows}
          pageSize={ledger.pageSize}
        />
      )}

      {filteredBySearch && (
        <Alert className="print-hide">
          <Info className="size-4" />
          <AlertTitle>Search active</AlertTitle>
          <AlertDescription>
            Showing {ledger.totalRows} of {ledger.officialRowCount} ledger{' '}
            {ledger.officialRowCount === 1 ? 'row' : 'rows'} matching “{q}”. Totals remain the official period totals.{' '}
            <Link
              href={buildUrl(`/ledger/${party.id}`, { ...paginationParams, q: undefined })}
              className="font-semibold underline underline-offset-2"
            >
              Clear search
            </Link>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export default privatePage(PartyLedgerPage);
export const generateMetadata = privatePage(pageMetadata);
