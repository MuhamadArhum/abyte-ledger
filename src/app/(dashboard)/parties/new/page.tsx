import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { PartyForm } from '@/features/parties/party-form';

export const metadata: Metadata = { title: 'Add New Party' };

function NewPartyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="Add New Party"
        description="Enter a name to start a ledger."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/parties">
              <ArrowLeft className="size-4" /> Back to Parties
            </Link>
          </Button>
        }
      />
      <PartyForm mode="create" />
    </div>
  );
}

export default privatePage(NewPartyPage);
