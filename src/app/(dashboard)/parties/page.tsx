import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { UserPlus } from 'lucide-react';
import { resolvePageParams, type RawSearchParams } from '@/lib/search-params';
import { partyListQuerySchema } from '@/validations/party';
import { listParties } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { PartiesTable } from '@/features/parties/parties-table';

export const metadata: Metadata = { title: 'Parties' };

async function PartiesPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const query = await resolvePageParams(searchParams, partyListQuerySchema);
  const result = await listParties(query);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Parties"
        description="Manage customers, suppliers, employees and other accounts. Balances are always calculated from the opening balance and all valid transactions."
        actions={
          <Button asChild size="sm">
            <Link href="/parties/new">
              <UserPlus className="size-4" /> Add New Party
            </Link>
          </Button>
        }
      />
      <PartiesTable result={result} query={query} />
    </div>
  );
}

export default privatePage(PartiesPage);
