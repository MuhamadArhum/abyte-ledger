import { aggregateOutstanding } from '@/lib/accounting';
import { getTodayInTimeZone, listMonthKeys, monthLabel } from '@/lib/dates';
import { prisma } from '@/lib/prisma';
import type { DashboardDTO } from '@/types';
import { computePartyFinancials, monthlyTotals, sumTransactions } from '@/services/accounting.service';
import { toTransactionDTO } from '@/services/transaction.service';
import type { Transaction } from '@/generated/prisma/client';

export async function getDashboard(params: { startDate: string; endDate: string }): Promise<DashboardDTO> {
  const { startDate, endDate } = params;

  const [parties, settings, monthlyMap, recent] = await Promise.all([
    prisma.party.findMany({
      select: {
        id: true,
        partyCode: true,
        name: true,
        accountType: true,
        phone: true,
        status: true,
        openingBalanceMinor: true,
        openingBalanceType: true,
        openingBalanceDate: true,
      },
    }),
    prisma.settings.findUnique({ where: { id: 'singleton' } }),
    monthlyTotals({ startDate, endDate }),
    prisma.transaction.findMany({
      where: { deletedAt: null },
      include: { party: { select: { id: true, partyCode: true, name: true, status: true } } },
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: 6,
    }),
  ]);

  const today = getTodayInTimeZone(settings?.timezone ?? 'Asia/Karachi');
  const todaySums = await sumTransactions({ startDate: today, endDate: today });

  // Party financials as of endDate (with period totals for startDate..endDate).
  const financials = await computePartyFinancials({
    parties,
    startDate,
    endDate,
  });

  let periodDebit = 0n;
  let periodCredit = 0n;
  const balances: bigint[] = [];
  const outstanding = financials
    .map((f) => {
      periodDebit += f.periodDebitMinor;
      periodCredit += f.periodCreditMinor;
      balances.push(f.closingBalanceMinor);
      return {
        partyId: f.party.id,
        partyCode: f.party.partyCode,
        name: f.party.name,
        accountType: f.party.accountType as DashboardDTO['outstandingParties'][number]['accountType'],
        balanceMinor: f.closingBalanceMinor,
        balanceKind: f.closingKind,
      };
    })
    .filter((p) => BigInt(p.balanceMinor) !== 0n)
    .sort((a, b) => {
      const absA = BigInt(a.balanceMinor) < 0n ? -BigInt(a.balanceMinor) : BigInt(a.balanceMinor);
      const absB = BigInt(b.balanceMinor) < 0n ? -BigInt(b.balanceMinor) : BigInt(b.balanceMinor);
      if (absA !== absB) return absA > absB ? -1 : 1;
      return a.partyCode.localeCompare(b.partyCode);
    })
    .slice(0, 8);

  const { receivablesMinor, payablesMinor, netOutstandingMinor } = aggregateOutstanding(balances);

  // Monthly series restricted to the selected range (last 24 months max).
  let keys = listMonthKeys(startDate, endDate, 240);
  if (keys.length > 24) keys = keys.slice(-24);
  const monthly = keys.map((key) => {
    const bucket = monthlyMap.get(key);
    return {
      month: key,
      label: monthLabel(key),
      debitMinor: (bucket?.debitMinor ?? 0n).toString(),
      creditMinor: (bucket?.creditMinor ?? 0n).toString(),
      transactionCount: bucket?.count ?? 0,
    };
  });

  const activeParties = parties.filter((p) => p.status === 'ACTIVE').length;

  return {
    range: {
      startDate,
      endDate,
      preset: 'custom',
      label: `${startDate} → ${endDate}`,
    },
    today,
    cards: {
      totalParties: parties.length,
      activeParties,
      totalDebitMinor: periodDebit.toString(),
      totalCreditMinor: periodCredit.toString(),
      receivablesMinor: receivablesMinor.toString(),
      payablesMinor: payablesMinor.toString(),
      netOutstandingMinor: netOutstandingMinor.toString(),
      todayDebitMinor: todaySums.debitMinor.toString(),
      todayCreditMinor: todaySums.creditMinor.toString(),
    },
    charts: {
      monthly,
      receivablesMinor: receivablesMinor.toString(),
      payablesMinor: payablesMinor.toString(),
    },
    recentTransactions: recent.map((txn) =>
      toTransactionDTO(txn as Transaction & { party: { id: string; partyCode: string; name: string; status: string } }),
    ),
    outstandingParties: outstanding.map((p) => ({ ...p, balanceMinor: p.balanceMinor.toString() })),
  };
}
