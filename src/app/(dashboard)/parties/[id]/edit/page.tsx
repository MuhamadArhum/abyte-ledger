import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getParty } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { PartyForm } from '@/features/parties/party-form';

type Props = { params: Promise<{ id: string }> };

async function pageMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const party = await getParty(id);
  return { title: party ? `Edit ${party.name}` : 'Party Not Found' };
}

async function EditPartyPage({ params }: Props) {
  const { id } = await params;
  const party = await getParty(id);
  if (!party) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={`Edit ${party.name}`}
        description={`Update the details for party ${party.partyCode}. Changes to the opening balance are reflected in the ledger immediately.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href={`/parties/${party.id}`}>
              <ArrowLeft className="size-4" /> Back to Party
            </Link>
          </Button>
        }
      />
      <PartyForm mode="edit" party={party} />
    </div>
  );
}

export default privatePage(EditPartyPage);
export const generateMetadata = privatePage(pageMetadata);
