import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { getTransaction } from '@/services/transaction.service';
import { getParty } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { TransactionForm } from '@/features/transactions/transaction-form';
import type { PartyOptionDTO } from '@/types';

type Props = { params: Promise<{ id: string }> };

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const txn = await getTransaction(id);
  return { title: txn ? `Edit ${txn.transactionNumber}` : 'Transaction Not Found' };
}

async function EditTransactionPage({ params }: Props) {
  const { id } = await params;
  const txn = await getTransaction(id);
  if (!txn) notFound();

  const party = await getParty(txn.partyId);
  const initialParty: PartyOptionDTO | null =
    party !== null
      ? {
          id: party.id,
          partyCode: party.partyCode,
          name: party.name,
          accountType: party.accountType,
          status: party.status,
          balanceMinor: party.balanceMinor,
          balanceKind: party.balanceKind,
        }
      : null;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={`Edit ${txn.transactionNumber}`}
        description="Update this entry. Changes immediately recalculate the party balance and all dependent figures."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/transactions/${txn.id}`}>
              <ArrowLeft className="size-4" /> Back to Transaction
            </Link>
          </Button>
        }
      />
      {txn.deletedAt ? (
        <Alert variant="destructive">
          <Trash2 className="size-4" />
          <AlertTitle>Deleted transactions cannot be edited</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>Restore this transaction first, then edit it.</p>
            <Button asChild size="sm" variant="outline" className="bg-background">
              <Link href={`/transactions/${txn.id}`}>Open Transaction</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <TransactionForm
          mode="edit"
          transaction={txn}
          initialParty={initialParty}
          defaultDate={txn.transactionDate}
          defaultType={txn.transactionType}
        />
      )}
    </div>
  );
}

export default privatePage(EditTransactionPage);
export const generateMetadata = privatePage(pageMetadata);
