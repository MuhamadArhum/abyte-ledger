import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  BookOpen,
  CalendarDays,
  Clock3,
  FileText,
  Hash,
  Info,
  Pencil,
  Printer,
  ReceiptText,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import { PAYMENT_METHODS, PARTY_STATUSES, labelFor } from '@/constants';
import { formatDateString, formatDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { getTransaction } from '@/services/transaction.service';
import { getSettingsRecord } from '@/services/settings.service';
import { PageHeader } from '@/components/shared/page-header';
import { TransactionActions } from '@/features/transactions/transaction-actions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

type Props = { params: Promise<{ id: string }> };

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const txn = await getTransaction(id);
  return { title: txn ? `Transaction ${txn.transactionNumber}` : 'Transaction Not Found' };
}

function DetailRow({ icon: Icon, label, children }: { icon: typeof Hash; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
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

async function TransactionDetailPage({ params }: Props) {
  const { id } = await params;
  const [txn, settings] = await Promise.all([getTransaction(id), getSettingsRecord()]);
  if (!txn) notFound();

  const symbol = settings.currencySymbol;
  const dateFormat = settings.dateFormat;
  const isDeleted = txn.deletedAt !== null;
  const isDebit = txn.transactionType === 'DEBIT';

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Transaction ${txn.transactionNumber}`}
        eyebrow={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className={
                isDebit
                  ? 'border-transparent bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'border-transparent bg-rose-100 text-rose-800 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300'
              }
            >
              {isDebit ? 'Debit Entry' : 'Credit Entry'}
            </Badge>
            {isDeleted && <Badge variant="destructive">Deleted</Badge>}
            <Badge variant="outline" className="font-normal">
              {formatDateString(txn.transactionDate, dateFormat)}
            </Badge>
          </div>
        }
        description={`Recorded on ${formatDateTime(txn.createdAt, settings.timezone, dateFormat)}${txn.updatedAt !== txn.createdAt ? ` · last updated ${formatDateTime(txn.updatedAt, settings.timezone, dateFormat)}` : ''}.`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/transactions">
                <ArrowLeft className="size-4" /> Back
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/ledger/${txn.partyId}`}>
                <BookOpen className="size-4" /> Party Ledger
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/transactions/${txn.id}/print`} target="_blank">
                <Printer className="size-4" /> Print Voucher
              </Link>
            </Button>
            {!isDeleted && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/transactions/${txn.id}/edit`}>
                  <Pencil className="size-4" /> Edit
                </Link>
              </Button>
            )}
            <TransactionActions transaction={txn} />
          </>
        }
      />

      {isDeleted && (
        <Alert variant="destructive">
          <Trash2 className="size-4" />
          <AlertTitle>This transaction is deleted</AlertTitle>
          <AlertDescription>
            It was soft-deleted on {txn.deletedAt ? formatDateTime(txn.deletedAt, settings.timezone, dateFormat) : '—'}{' '}
            and is excluded from all party balances, ledgers, dashboard figures and reports. Restore it to include it in
            calculations again. Deleted transactions cannot be edited.
          </AlertDescription>
        </Alert>
      )}

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-none lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ReceiptText className="size-4 text-primary" /> Transaction Details
            </CardTitle>
            <CardDescription>Full details of this ledger entry.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className={
                isDebit
                  ? 'flex flex-col gap-1 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40'
                  : 'flex flex-col gap-1 rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40'
              }
            >
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {isDebit ? (
                  <ArrowDownCircle className="size-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ArrowUpCircle className="size-4 text-rose-600 dark:text-rose-400" />
                )}
                {isDebit ? 'Debit Amount (Receivable increase)' : 'Credit Amount (Payable increase)'}
              </span>
              <span
                className={
                  isDebit
                    ? 'text-3xl font-bold tracking-tight text-emerald-800 tabular-nums dark:text-emerald-300'
                    : 'text-3xl font-bold tracking-tight text-rose-800 tabular-nums dark:text-rose-300'
                }
              >
                {formatMoney(BigInt(txn.amountMinor), symbol)}
              </span>
              <span className="text-sm text-muted-foreground">{txn.description}</span>
            </div>

            <div className="divide-y">
              <DetailRow icon={Hash} label="Transaction Number">
                <span className="font-mono">{txn.transactionNumber}</span>
              </DetailRow>
              <DetailRow icon={CalendarDays} label="Transaction Date">
                {formatDateString(txn.transactionDate, dateFormat)}{' '}
                <span className="text-xs text-muted-foreground">({txn.transactionDate})</span>
              </DetailRow>
              <DetailRow icon={FileText} label="Details">
                {txn.description}
              </DetailRow>
              <DetailRow icon={FileText} label="Narration">
                {txn.narration || '-'}
              </DetailRow>
              <DetailRow icon={Info} label="Reference / Invoice Number">
                {txn.referenceNumber || <span className="text-muted-foreground">Not provided</span>}
              </DetailRow>
              <DetailRow icon={Wallet} label="Payment Method">
                {txn.paymentMethod ? (
                  labelFor(PAYMENT_METHODS, txn.paymentMethod)
                ) : (
                  <span className="text-muted-foreground">Not specified</span>
                )}
              </DetailRow>
              <DetailRow icon={FileText} label="Notes">
                {txn.notes ? (
                  <span className="whitespace-pre-line">{txn.notes}</span>
                ) : (
                  <span className="text-muted-foreground">No notes</span>
                )}
              </DetailRow>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound className="size-4 text-primary" /> Party
              </CardTitle>
              <CardDescription>The account this entry belongs to.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Link
                  href={`/parties/${txn.party.id}`}
                  className="text-base font-semibold text-foreground hover:text-primary hover:underline"
                >
                  {txn.party.name}
                </Link>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="font-mono">{txn.party.partyCode}</span>
                  <Badge variant={txn.party.status === 'ACTIVE' ? 'secondary' : 'outline'} className="text-[10px]">
                    {labelFor(PARTY_STATUSES, txn.party.status)}
                  </Badge>
                </p>
              </div>
              <Separator />
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link href={`/parties/${txn.party.id}`}>Party Details</Link>
                </Button>
                <Button asChild variant="outline" size="sm" className="flex-1">
                  <Link href={`/ledger/${txn.partyId}`}>Open Ledger</Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock3 className="size-4 text-primary" /> Audit Information
              </CardTitle>
              <CardDescription>Timestamps and record status.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Created</span>
                <span className="text-right text-xs font-medium">
                  {formatDateTime(txn.createdAt, settings.timezone, dateFormat)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Last Updated</span>
                <span className="text-right text-xs font-medium">
                  {formatDateTime(txn.updatedAt, settings.timezone, dateFormat)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Status</span>
                <Badge variant={isDeleted ? 'destructive' : 'secondary'} className="text-[10px]">
                  {isDeleted ? 'Deleted (excluded)' : 'Active (included in balances)'}
                </Badge>
              </div>
              {isDeleted && txn.deletedAt && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Deleted At</span>
                  <span className="text-right text-xs font-medium">
                    {formatDateTime(txn.deletedAt, settings.timezone, dateFormat)}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}

export default privatePage(TransactionDetailPage);
export const generateMetadata = privatePage(pageMetadata);
