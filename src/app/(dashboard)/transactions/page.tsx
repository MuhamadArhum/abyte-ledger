import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import { resolvePageParams, type RawSearchParams } from '@/lib/search-params';
import { transactionListQuerySchema } from '@/validations/transaction';
import { listTransactions } from '@/services/transaction.service';
import { getParty } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { TransactionsTable } from '@/features/transactions/transactions-table';
import type { PartyOptionDTO } from '@/types';

export const metadata: Metadata = { title: 'Transactions' };

async function TransactionsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const query = await resolvePageParams(searchParams, transactionListQuerySchema);
  const result = await listTransactions(query);

  let initialParty: PartyOptionDTO | null = null;
  if (query.partyId !== 'ALL') {
    const party = await getParty(query.partyId);
    if (party) {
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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transactions"
        description="All debit and credit entries. Soft-deleted transactions are kept for audit and excluded from every balance and report."
        actions={
          <>
            <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700">
              <Link href="/transactions/new?type=DEBIT">
                <ArrowDownCircle className="size-4" /> Add Debit
              </Link>
            </Button>
            <Button asChild size="sm" className="bg-rose-600 hover:bg-rose-700">
              <Link href="/transactions/new?type=CREDIT">
                <ArrowUpCircle className="size-4" /> Add Credit
              </Link>
            </Button>
          </>
        }
      />
      <TransactionsTable result={result} query={query} initialParty={initialParty} />
    </div>
  );
}

export default privatePage(TransactionsPage);
