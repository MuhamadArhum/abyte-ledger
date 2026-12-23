import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpen,
  CalendarClock,
  CircleUserRound,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ReceiptText,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { ACCOUNT_TYPES, PARTY_STATUSES, PAYMENT_METHODS, labelFor } from '@/constants';
import { classifyBalance } from '@/lib/accounting';
import { formatDateString, formatDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { buildUrl } from '@/components/shared/pagination';
import { getParty } from '@/services/party.service';
import { listTransactions } from '@/services/transaction.service';
import { getSettingsRecord } from '@/services/settings.service';
import { transactionListQuerySchema } from '@/validations/transaction';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard } from '@/components/shared/stat-card';
import { BalanceText } from '@/components/shared/money';
import { EmptyState } from '@/components/shared/empty-state';
import { PartyActions } from '@/features/parties/party-actions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Props = { params: Promise<{ id: string }> };

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const party = await getParty(id);
  return { title: party ? party.name : 'Party Not Found' };
}

function InfoRow({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        <div className="break-words text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

async function PartyDetailPage({ params }: Props) {
  const { id } = await params;
  const [party, settings] = await Promise.all([getParty(id), getSettingsRecord()]);
  if (!party) notFound();

  const symbol = settings.currencySymbol;
  const dateFormat = settings.dateFormat;
  const txnQuery = transactionListQuerySchema.parse({ partyId: id, view: 'active', pageSize: 10 });
  const recent = await listTransactions(txnQuery);
  const openingMinor = BigInt(party.openingBalanceMinor);
  const signedOpening = openingMinor === 0n ? 0n : party.openingBalanceType === 'CREDIT' ? -openingMinor : openingMinor;
  const openingKind = classifyBalance(signedOpening);
  const allTxnsHref = buildUrl('/transactions', { partyId: id });

  return (
    <div className="space-y-5">
      <PageHeader
        title={party.name}
        eyebrow={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="font-mono text-[11px]">
              {party.partyCode}
            </Badge>
            <Badge
              variant={party.status === 'ACTIVE' ? 'default' : 'outline'}
              className={party.status === 'ARCHIVED' ? 'border-amber-300 text-amber-800 dark:text-amber-300' : ''}
            >
              {labelFor(PARTY_STATUSES, party.status)}
            </Badge>
            <Badge variant="outline" className="font-normal">
              {labelFor(ACCOUNT_TYPES, party.accountType)}
            </Badge>
          </div>
        }
        description={`Party account created on ${formatDateTime(party.createdAt, settings.timezone, dateFormat)} · last updated ${formatDateTime(party.updatedAt, settings.timezone, dateFormat)}.`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/parties">
                <ArrowLeft className="size-4" /> Back
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/ledger/${party.id}`}>
                <BookOpen className="size-4" /> View Ledger
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/parties/${party.id}/edit`}>
                <Pencil className="size-4" /> Edit
              </Link>
            </Button>
            {party.status === 'ACTIVE' && (
              <>
                <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700">
                  <Link href={`/transactions/new?type=DEBIT&partyId=${party.id}`}>
                    <ArrowDownCircle className="size-4" /> Add Debit
                  </Link>
                </Button>
                <Button asChild size="sm" className="bg-rose-600 hover:bg-rose-700">
                  <Link href={`/transactions/new?type=CREDIT&partyId=${party.id}`}>
                    <ArrowUpCircle className="size-4" /> Add Credit
                  </Link>
                </Button>
              </>
            )}
            <PartyActions party={party} />
          </>
        }
      />

      {party.status === 'ARCHIVED' && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Archive className="size-4" />
          <AlertTitle>This party is archived</AlertTitle>
          <AlertDescription>
            New transactions cannot be recorded for archived parties. Its full ledger history and balances remain
            included in reports and totals. Restore the party to add new entries.
          </AlertDescription>
        </Alert>
      )}

      <section aria-label="Party balance summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Current Balance"
          value={<BalanceText minor={party.balanceMinor} showCurrency={false} className="text-lg" />}
          hint={classifyBalance(BigInt(party.balanceMinor)).label}
          icon={Scale}
          tone={party.balanceKind === 'RECEIVABLE' ? 'emerald' : party.balanceKind === 'PAYABLE' ? 'rose' : 'default'}
        />
        <StatCard
          label="Total Debit"
          value={formatMoney(BigInt(party.totalDebitMinor), symbol)}
          hint={`${party.transactionCount} valid ${party.transactionCount === 1 ? 'transaction' : 'transactions'}`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          label="Total Credit"
          value={formatMoney(BigInt(party.totalCreditMinor), symbol)}
          hint="All valid credit transactions"
          icon={TrendingDown}
          tone="rose"
        />
        <StatCard
          label="Opening Balance"
          value={
            openingMinor === 0n ? (
              <span className="text-muted-foreground">Rs. 0.00 Settled</span>
            ) : (
              <span className="flex flex-wrap items-center gap-1.5">
                <span>{formatMoney(openingMinor, symbol)}</span>
                <span
                  className={
                    party.openingBalanceType === 'DEBIT'
                      ? 'rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                  }
                >
                  {party.openingBalanceType === 'DEBIT' ? 'Dr' : 'Cr'}
                </span>
              </span>
            )
          }
          hint={
            openingMinor === 0n
              ? 'No opening balance'
              : `${openingKind.label} · effective ${formatDateString(party.openingBalanceDate, dateFormat)}`
          }
          icon={CalendarClock}
          tone="blue"
          valueClassName="text-base"
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <CircleUserRound className="size-4 text-primary" /> Party Information
            </CardTitle>
            <CardDescription>Contact details and notes recorded for this party.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            <InfoRow icon={Phone} label="Phone Number">
              {party.phone || <span className="text-muted-foreground">Not provided</span>}
            </InfoRow>
            <InfoRow icon={Mail} label="Email Address">
              {party.email || <span className="text-muted-foreground">Not provided</span>}
            </InfoRow>
            <InfoRow icon={MapPin} label="Address">
              {party.address ? (
                <span className="whitespace-pre-line">{party.address}</span>
              ) : (
                <span className="text-muted-foreground">Not provided</span>
              )}
            </InfoRow>
            <InfoRow icon={ReceiptText} label="Notes">
              {party.notes ? (
                <span className="whitespace-pre-line">{party.notes}</span>
              ) : (
                <span className="text-muted-foreground">No notes</span>
              )}
            </InfoRow>
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="size-4 text-primary" /> Balance Breakdown
            </CardTitle>
            <CardDescription>How the current balance is calculated.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">
                  Opening Balance
                  {openingMinor > 0n && party.openingBalanceDate
                    ? ` (${formatDateString(party.openingBalanceDate, dateFormat)})`
                    : ''}
                </dt>
                <dd className="font-medium tabular-nums">
                  {signedOpening === 0n ? formatMoney(0n, symbol) : `${formatMoney(signedOpening, symbol)}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Plus Total Debit</dt>
                <dd className="font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                  + {formatMoney(BigInt(party.totalDebitMinor), symbol)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Minus Total Credit</dt>
                <dd className="font-medium tabular-nums text-rose-700 dark:text-rose-400">
                  − {formatMoney(BigInt(party.totalCreditMinor), symbol)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-t pt-2">
                <dt className="font-semibold text-foreground">Current Balance</dt>
                <dd>
                  <BalanceText minor={party.balanceMinor} className="text-sm" short />
                </dd>
              </div>
            </dl>
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              Debit (Dr) balances are receivable from the party. Credit (Cr) balances are payable to the party.
              Soft-deleted transactions are excluded from all calculations.
            </p>
          </CardContent>
        </Card>
      </section>

      <Card className="shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <ReceiptText className="size-4 text-primary" /> Recent Transactions
            </CardTitle>
            <CardDescription>The latest valid transactions recorded against this party.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/ledger/${party.id}`}>
                <BookOpen className="size-4" /> Open Ledger
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={allTxnsHref}>View All ({recent.total})</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {recent.items.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No transactions for this party yet"
              description={
                party.status === 'ACTIVE'
                  ? 'Record a debit or credit entry to start building this party’s ledger.'
                  : 'This archived party has no valid transactions. Restore it to add new entries.'
              }
              action={
                party.status === 'ACTIVE' ? (
                  <>
                    <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700">
                      <Link href={`/transactions/new?type=DEBIT&partyId=${party.id}`}>Add Debit Entry</Link>
                    </Button>
                    <Button asChild size="sm" className="bg-rose-600 hover:bg-rose-700">
                      <Link href={`/transactions/new?type=CREDIT&partyId=${party.id}`}>Add Credit Entry</Link>
                    </Button>
                  </>
                ) : undefined
              }
            />
          ) : (
            <div data-slot="table-container">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Transaction No.</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead className="text-right">Debit</TableHead>
                    <TableHead className="text-right">Credit</TableHead>
                    <TableHead className="text-right">View</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.items.map((txn) => (
                    <TableRow key={txn.id}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">
                        {formatDateString(txn.transactionDate, dateFormat)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">{txn.transactionNumber}</TableCell>
                      <TableCell className="max-w-[260px] truncate" title={txn.description}>
                        {txn.description}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {labelFor(PAYMENT_METHODS, txn.paymentMethod)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                        {txn.transactionType === 'DEBIT' ? formatMoney(BigInt(txn.amountMinor), symbol) : '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums text-rose-700 dark:text-rose-400">
                        {txn.transactionType === 'CREDIT' ? formatMoney(BigInt(txn.amountMinor), symbol) : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild variant="ghost" size="sm" className="h-7 px-2">
                          <Link href={`/transactions/${txn.id}`}>View</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default privatePage(PartyDetailPage);
export const generateMetadata = privatePage(pageMetadata);
