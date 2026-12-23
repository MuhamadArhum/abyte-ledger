import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, BookOpen, UserPlus, Users } from 'lucide-react';
import { ACCOUNT_TYPES, PARTY_STATUSES, labelFor } from '@/constants';
import { firstParam, type RawSearchParams } from '@/lib/search-params';
import { getPartyOptions } from '@/services/party.service';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { BalanceText } from '@/components/shared/money';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LedgerPicker } from '@/features/ledger/ledger-picker';

export const metadata: Metadata = { title: 'Party Ledger' };

async function LedgerIndexPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const partyId = firstParam(sp, 'partyId');
  if (partyId) {
    redirect(`/ledger/${encodeURIComponent(partyId)}`);
  }

  const parties = await getPartyOptions({ includeArchived: true, limit: 100 });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Party Ledger"
        description="Select a party to view its complete debit and credit statement with a running balance. Ledgers can be filtered by date range, searched, exported to PDF/Excel and printed."
        actions={
          <Button asChild size="sm">
            <Link href="/parties/new">
              <UserPlus className="size-4" /> Add New Party
            </Link>
          </Button>
        }
      />

      <Card className="shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="size-4 text-primary" /> Find a Party Ledger
          </CardTitle>
          <CardDescription>Search by name, party ID or phone number, then open the ledger statement.</CardDescription>
        </CardHeader>
        <CardContent>
          <LedgerPicker />
        </CardContent>
      </Card>

      {parties.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No parties available"
          description="Add your first party to start viewing ledgers and recording transactions."
          action={
            <Button asChild>
              <Link href="/parties/new">
                <UserPlus className="size-4" /> Add New Party
              </Link>
            </Button>
          }
        />
      ) : (
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">All Parties</CardTitle>
            <CardDescription>
              Quick access to each party’s ledger. Showing up to 100 parties; use the search above to find any party by
              name, ID or phone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {parties.map((party) => (
                <li key={party.id}>
                  <Link
                    href={`/ledger/${party.id}`}
                    className="flex h-full items-center justify-between gap-3 rounded-xl border bg-background p-3 transition-colors hover:border-primary/40 hover:bg-accent/50"
                  >
                    <span className="min-w-0 space-y-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-foreground">{party.name}</span>
                        {party.status === 'ARCHIVED' && (
                          <Badge
                            variant="outline"
                            className="border-amber-300 text-[10px] text-amber-800 dark:text-amber-300"
                          >
                            {labelFor(PARTY_STATUSES, party.status)}
                          </Badge>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        <span className="font-mono">{party.partyCode}</span> ·{' '}
                        {labelFor(ACCOUNT_TYPES, party.accountType)}
                      </span>
                      <BalanceText minor={party.balanceMinor} short className="text-xs" />
                    </span>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <ArrowRight className="size-4" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default privatePage(LedgerIndexPage);
