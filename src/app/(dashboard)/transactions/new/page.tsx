import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDownCircle, ArrowLeft, ArrowUpCircle, UserPlus } from 'lucide-react';
import { getTodayInTimeZone } from '@/lib/dates';
import { firstParam, type RawSearchParams } from '@/lib/search-params';
import { getSettingsRecord } from '@/services/settings.service';
import { getParty, getPartyOptions } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { TransactionForm } from '@/features/transactions/transaction-form';
import type { PartyOptionDTO } from '@/types';

export const metadata: Metadata = { title: 'Add Transaction' };

async function NewTransactionPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const settings = await getSettingsRecord();
  const today = getTodayInTimeZone(settings.timezone);
  const typeParam = firstParam(sp, 'type');
  const defaultType = typeParam === 'CREDIT' ? 'CREDIT' : 'DEBIT';
  const partyIdParam = firstParam(sp, 'partyId');

  let initialParty: PartyOptionDTO | null = null;
  if (partyIdParam) {
    const party = await getParty(partyIdParam);
    if (party && party.status === 'ACTIVE') {
      initialParty = {
        id: party.id,
        partyCode: party.partyCode,
        name: party.name,
        accountType: party.accountType,
        status: party.status,
        balanceMinor: party.balanceMinor,
        balanceKind: party.balanceKind,
      };
    }
  }
  const activeOptions = initialParty ? null : await getPartyOptions({ limit: 1 });

  const isDebit = defaultType === 'DEBIT';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={isDebit ? 'Add Debit Entry' : 'Add Credit Entry'}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/transactions">
              <ArrowLeft className="size-4" /> Back to Transactions
            </Link>
          </Button>
        }
      />

      {activeOptions && activeOptions.length === 0 && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {isDebit ? <ArrowDownCircle className="size-4" /> : <ArrowUpCircle className="size-4" />}
          <AlertTitle>No active parties available</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>You need at least one active party before recording a transaction.</p>
            <Button asChild size="sm" variant="outline" className="bg-background">
              <Link href="/parties/new">
                <UserPlus className="size-4" /> Add New Party
              </Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {(!activeOptions || activeOptions.length > 0) && (
        <TransactionForm mode="create" defaultDate={today} defaultType={defaultType} initialParty={initialParty} />
      )}
    </div>
  );
}

export default privatePage(NewTransactionPage);
