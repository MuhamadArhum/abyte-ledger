import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ACCOUNT_TYPES, APP_NAME, DEVELOPER_NAME, PAYMENT_METHODS, TAGLINE, labelFor } from '@/constants';
import { formatDateString, formatDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { getTransaction } from '@/services/transaction.service';
import { getParty } from '@/services/party.service';
import { getSettingsRecord } from '@/services/settings.service';
import { Button } from '@/components/ui/button';
import { PrintControls } from '@/components/shared/print-button';

type Props = { params: Promise<{ id: string }> };

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const txn = await getTransaction(id);
  return { title: txn ? `Print Voucher ${txn.transactionNumber}` : 'Voucher Not Found' };
}

async function TransactionVoucherPage({ params }: Props) {
  const { id } = await params;
  const [txn, settings] = await Promise.all([getTransaction(id), getSettingsRecord()]);
  if (!txn) notFound();
  const party = await getParty(txn.partyId);
  const symbol = settings.currencySymbol;
  const dateFormat = settings.dateFormat;
  const isDebit = txn.transactionType === 'DEBIT';

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print-hide">
        <Button asChild variant="outline" size="sm">
          <Link href={`/transactions/${txn.id}`}>
            <ArrowLeft className="size-4" /> Back to Transaction
          </Link>
        </Button>
        <PrintControls label="Print Voucher" />
      </div>

      <div className="print-area rounded-xl border bg-white p-6 text-slate-900 shadow-none sm:p-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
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
              <h1 className="text-xl font-bold tracking-tight">{settings.companyName}</h1>
              <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                {settings.address && <p>{settings.address}</p>}
                {settings.phone && <p>Phone: {settings.phone}</p>}
                {settings.email && <p>Email: {settings.email}</p>}
              </div>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">Transaction Voucher</p>
            <p className="font-mono text-lg font-bold">{txn.transactionNumber}</p>
            <p
              className={
                isDebit
                  ? 'mt-1 inline-block rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold uppercase text-emerald-800'
                  : 'mt-1 inline-block rounded bg-rose-100 px-2 py-0.5 text-xs font-bold uppercase text-rose-800'
              }
            >
              {isDebit ? 'Debit Entry' : 'Credit Entry'}
            </p>
          </div>
        </header>

        <section className="grid gap-4 border-b py-5 sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Party</p>
            <p className="mt-1 text-base font-semibold">{txn.party.name}</p>
            <p className="text-sm text-slate-600">
              {txn.party.partyCode} · {labelFor(ACCOUNT_TYPES, party?.accountType)}
            </p>
            {party?.phone && <p className="text-sm text-slate-600">Phone: {party.phone}</p>}
            {party?.address && <p className="text-sm text-slate-600">{party.address}</p>}
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Transaction Date</p>
            <p className="mt-1 text-base font-semibold">{formatDateString(txn.transactionDate, dateFormat)}</p>
            <p className="text-sm text-slate-600">
              {txn.paymentMethod ? labelFor(PAYMENT_METHODS, txn.paymentMethod) : 'Payment method not specified'}
            </p>
            {txn.referenceNumber && <p className="text-sm text-slate-600">Reference: {txn.referenceNumber}</p>}
          </div>
        </section>

        <section className="border-b py-5">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="pb-2 font-semibold">Description</th>
                <th className="pb-2 text-right font-semibold">{isDebit ? 'Debit Amount' : 'Credit Amount'}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-3 pr-4 align-top">
                  {txn.description}
                  {txn.narration && <p>{txn.narration}</p>}
                </td>
                <td className="whitespace-nowrap py-3 text-right align-top text-lg font-bold tabular-nums">
                  {formatMoney(BigInt(txn.amountMinor), symbol)}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t">
                <td className="pt-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Total</td>
                <td className="pt-3 text-right text-lg font-bold tabular-nums">
                  {formatMoney(BigInt(txn.amountMinor), symbol)}
                </td>
              </tr>
            </tfoot>
          </table>
          {txn.notes && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Notes</p>
              <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{txn.notes}</p>
            </div>
          )}
          {txn.deletedAt && (
            <p className="mt-4 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              This transaction is deleted and excluded from all balances and reports.
            </p>
          )}
        </section>

        <section className="grid gap-8 pt-10 text-xs text-slate-600 sm:grid-cols-2">
          <div>
            <div className="border-t border-slate-400 pt-1.5">Prepared By / Authorised Signature</div>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1.5">Received By / Party Signature</div>
          </div>
        </section>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[10px] text-slate-500">
          <span>
            Generated on {formatDateTime(new Date(), settings.timezone, dateFormat)} · {APP_NAME}
          </span>
          <span>
            Developed by {DEVELOPER_NAME} — {TAGLINE}
          </span>
        </footer>
      </div>
    </div>
  );
}

export default privatePage(TransactionVoucherPage);
export const generateMetadata = privatePage(pageMetadata);
