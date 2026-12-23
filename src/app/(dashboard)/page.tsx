import { privatePage } from '@/lib/company';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  BookOpen,
  CircleDollarSign,
  Clock3,
  FileBarChart2,
  HandCoins,
  Landmark,
  PlusCircle,
  ReceiptText,
  Scale,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { ACCOUNT_TYPES, labelFor } from '@/constants';
import { classifyBalance } from '@/lib/accounting';
import { formatDateString, getTodayInTimeZone } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { resolveDateRangeInput } from '@/lib/report-range';
import { firstParam, type RawSearchParams } from '@/lib/search-params';
import { cn } from '@/lib/utils';
import { getDashboard } from '@/services/dashboard.service';
import { getSettingsRecord } from '@/services/settings.service';
import { PageHeader } from '@/components/shared/page-header';
import { StatCard, type StatTone } from '@/components/shared/stat-card';
import { EmptyState } from '@/components/shared/empty-state';
import { BalanceText } from '@/components/shared/money';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DashboardFilter, DashboardFilterError } from '@/features/dashboard/dashboard-filter';
import { MonthlyFlowChart, MonthlyTrendChart, OutstandingDonut } from '@/features/dashboard/dashboard-charts';
import type { DashboardDTO } from '@/types';

export const metadata: Metadata = { title: 'Dashboard' };

type SignedCard = {
  label: string;
  value: string;
  kind: 'RECEIVABLE' | 'PAYABLE' | 'SETTLED';
};

function netCardValue(netMinor: bigint, symbol: string): SignedCard {
  const kind = classifyBalance(netMinor);
  return {
    label: 'Net Outstanding Balance',
    value: formatMoney(netMinor, symbol),
    kind: kind.kind,
  };
}

const quickActions = [
  {
    href: '/parties/new',
    label: 'Add New Party',
    description: 'Create a new party account',
    icon: Users,
    tone: 'blue' as StatTone,
  },
  {
    href: '/transactions/new?type=DEBIT',
    label: 'Add Debit Entry',
    description: 'Record an amount receivable',
    icon: ArrowDownCircle,
    tone: 'emerald' as StatTone,
  },
  {
    href: '/transactions/new?type=CREDIT',
    label: 'Add Credit Entry',
    description: 'Record an amount payable',
    icon: ArrowUpCircle,
    tone: 'rose' as StatTone,
  },
  {
    href: '/ledger',
    label: 'View Party Ledger',
    description: 'Open a party’s full statement',
    icon: BookOpen,
    tone: 'indigo' as StatTone,
  },
  {
    href: '/reports',
    label: 'View Reports',
    description: 'Generate and export reports',
    icon: FileBarChart2,
    tone: 'amber' as StatTone,
  },
];

async function DashboardPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const sp = await searchParams;
  const settings = await getSettingsRecord();
  const today = getTodayInTimeZone(settings.timezone);
  const presetInput = firstParam(sp, 'preset') ?? 'this_month';
  let rangeError: string | null = null;
  let range: { startDate: string; endDate: string; preset: string };
  try {
    range = resolveDateRangeInput(
      {
        preset: presetInput,
        startDate: firstParam(sp, 'startDate'),
        endDate: firstParam(sp, 'endDate'),
      },
      today,
      settings.financialYearStartMonth,
    );
  } catch (error) {
    rangeError = error instanceof Error ? error.message : 'Invalid date range. Showing this month instead.';
    range = resolveDateRangeInput({ preset: 'this_month' }, today, settings.financialYearStartMonth);
  }

  const data: DashboardDTO = await getDashboard({ startDate: range.startDate, endDate: range.endDate });
  data.range.preset = range.preset;

  const symbol = settings.currencySymbol;
  const dateFormat = settings.dateFormat;
  const endDateLabel = formatDateString(range.endDate, dateFormat);
  const startDateLabel = formatDateString(range.startDate, dateFormat);
  const rangeLabel =
    range.preset === 'custom' ? `${startDateLabel} – ${endDateLabel}` : `${startDateLabel} – ${endDateLabel}`;

  const cards = data.cards;
  const net = netCardValue(BigInt(cards.netOutstandingMinor), symbol);
  const allCards: Array<{
    label: string;
    value: React.ReactNode;
    hint?: React.ReactNode;
    icon: typeof Users;
    tone: StatTone;
  }> = [
    {
      label: 'Total Parties',
      value: String(cards.totalParties),
      hint: `${cards.activeParties} active · ${cards.totalParties - cards.activeParties} archived`,
      icon: Users,
      tone: 'blue',
    },
    {
      label: 'Active Parties',
      value: String(cards.activeParties),
      hint: 'Available for new transactions',
      icon: UserCheck,
      tone: 'emerald',
    },
    {
      label: 'Total Debit',
      value: formatMoney(BigInt(cards.totalDebitMinor), symbol),
      hint: `${startDateLabel} – ${endDateLabel}`,
      icon: TrendingUp,
      tone: 'emerald',
    },
    {
      label: 'Total Credit',
      value: formatMoney(BigInt(cards.totalCreditMinor), symbol),
      hint: `${startDateLabel} – ${endDateLabel}`,
      icon: TrendingDown,
      tone: 'rose',
    },
    {
      label: 'Total Receivables',
      value: formatMoney(BigInt(cards.receivablesMinor), symbol),
      hint: `As of ${endDateLabel}`,
      icon: HandCoins,
      tone: 'emerald',
    },
    {
      label: 'Total Payables',
      value: formatMoney(BigInt(cards.payablesMinor), symbol),
      hint: `As of ${endDateLabel}`,
      icon: ReceiptText,
      tone: 'rose',
    },
    {
      label: 'Net Outstanding Balance',
      value: (
        <span className="flex flex-wrap items-center gap-1.5">
          <span>{net.value}</span>
          <span
            className={cn(
              'rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide',
              net.kind === 'RECEIVABLE'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : net.kind === 'PAYABLE'
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            {net.kind === 'RECEIVABLE' ? 'Net Receivable' : net.kind === 'PAYABLE' ? 'Net Payable' : 'Settled'}
          </span>
        </span>
      ),
      hint: `Receivables − Payables as of ${endDateLabel}`,
      icon: Scale,
      tone: 'indigo',
    },
    {
      label: "Today's Debit",
      value: formatMoney(BigInt(cards.todayDebitMinor), symbol),
      hint: formatDateString(data.today, dateFormat),
      icon: ArrowDownCircle,
      tone: 'blue',
    },
    {
      label: "Today's Credit",
      value: formatMoney(BigInt(cards.todayCreditMinor), symbol),
      hint: formatDateString(data.today, dateFormat),
      icon: ArrowUpCircle,
      tone: 'amber',
    },
  ];

  const hasParties = cards.totalParties > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard"
        description="Balances and activity across your parties."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/parties/new">
                <PlusCircle className="size-4" /> Add Party
              </Link>
            </Button>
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

      <Card className="py-0 shadow-none">
        <CardContent className="space-y-2 p-3">
          <DashboardFilter
            preset={range.preset}
            startDate={range.startDate}
            endDate={range.endDate}
            rangeLabel={rangeLabel}
          />
          {rangeError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{rangeError}</span>
            </div>
          )}
          {rangeError && <DashboardFilterError message="" />}
        </CardContent>
      </Card>

      <section aria-label="Financial summary">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {[6, 4, 5, 0, 2, 3, 1, 7, 8]
            .map((i) => allCards[i])
            .map((card, index) => (
              <StatCard
                key={card.label}
                className={index === 0 ? 'net-card col-span-2 md:col-span-1' : index < 3 ? 'balance-card' : ''}
                label={card.label}
                value={card.value}
                hint={card.hint}
                icon={card.icon}
                tone={card.tone}
                valueClassName="text-base sm:text-lg"
              />
            ))}
        </div>
      </section>

      {!hasParties && (
        <EmptyState
          icon={Wallet}
          title="Start by adding your first party"
          description="Create a party (customer, supplier, employee or person) to begin recording debit and credit transactions. This dashboard fills with real figures as soon as you add data."
          action={
            <>
              <Button asChild>
                <Link href="/parties/new">
                  <Users className="size-4" /> Add New Party
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/settings">Configure Company Settings</Link>
              </Button>
            </>
          }
        />
      )}

      <section aria-label="Charts" className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <MonthlyFlowChart monthly={data.charts.monthly} />
        </div>
        <OutstandingDonut receivablesMinor={data.charts.receivablesMinor} payablesMinor={data.charts.payablesMinor} />
        <div className="xl:col-span-2">
          <MonthlyTrendChart monthly={data.charts.monthly} />
        </div>
        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="size-4 text-primary" /> Quick Actions
            </CardTitle>
            <CardDescription>Jump straight to common ledger tasks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.href}
                  href={action.href}
                  className="flex items-center gap-3 rounded-lg border border-transparent px-2 py-2 transition-colors hover:border-border hover:bg-accent"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">{action.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{action.description}</span>
                  </span>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-3" aria-label="Recent activity and outstanding parties">
        <Card className="shadow-none xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Banknote className="size-4 text-primary" /> Recent Transactions
              </CardTitle>
              <CardDescription>The latest six valid transactions recorded in the ledger.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link href="/transactions">View All</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {data.recentTransactions.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No transactions yet"
                description="Record a debit or credit entry to see it listed here."
                action={
                  <Button asChild size="sm">
                    <Link href="/transactions/new?type=DEBIT">Add Debit Entry</Link>
                  </Button>
                }
              />
            ) : (
              <div data-slot="table-container">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Transaction No.</TableHead>
                      <TableHead>Party Name</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Debit</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead className="text-right">View</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentTransactions.map((txn) => (
                      <TableRow key={txn.id}>
                        <TableCell className="whitespace-nowrap text-xs tabular-nums">
                          {formatDateString(txn.transactionDate, dateFormat)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">{txn.transactionNumber}</TableCell>
                        <TableCell className="max-w-[160px] truncate font-medium">{txn.party.name}</TableCell>
                        <TableCell className="max-w-[220px] truncate text-muted-foreground" title={txn.description}>
                          {txn.description}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                          {txn.transactionType === 'DEBIT' ? formatMoney(BigInt(txn.amountMinor), symbol) : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-rose-700 dark:text-rose-400">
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

        <Card className="shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="size-4 text-primary" /> Outstanding Parties
            </CardTitle>
            <CardDescription>Largest outstanding balances as of {endDateLabel}.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.outstandingParties.length === 0 ? (
              <EmptyState
                icon={CircleDollarSign}
                title="No outstanding balances"
                description="Every party account has a zero balance as of the selected end date."
              />
            ) : (
              <ul className="divide-y">
                {data.outstandingParties.map((party) => (
                  <li
                    key={party.partyId}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-medium text-foreground">{party.name}</p>
                      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="font-mono">{party.partyCode}</span>
                        <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">
                          {labelFor(ACCOUNT_TYPES, party.accountType)}
                        </Badge>
                      </p>
                      <BalanceText minor={party.balanceMinor} className="text-xs" short />
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-7 shrink-0 px-2 text-xs">
                      <Link href={`/ledger/${party.partyId}`}>View Ledger</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

export default privatePage(DashboardPage);
