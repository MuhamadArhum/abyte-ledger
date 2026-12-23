import { classifyBalance, signedOpeningBalance, type BalanceKind } from '@/lib/accounting';
import { prisma } from '@/lib/prisma';
import type { Party } from '@/generated/prisma/client';

export type PartyFinancialInput = Pick<
  Party,
  | 'id'
  | 'partyCode'
  | 'name'
  | 'accountType'
  | 'phone'
  | 'status'
  | 'openingBalanceMinor'
  | 'openingBalanceType'
  | 'openingBalanceDate'
>;

export type PartyFinancials = {
  party: PartyFinancialInput;
  /** Debits dated on or before the end date (valid transactions only). */
  totalDebitToEndMinor: bigint;
  totalCreditToEndMinor: bigint;
  /** Debits / credits within [startDate, endDate] (or all up to endDate when no startDate). */
  periodDebitMinor: bigint;
  periodCreditMinor: bigint;
  /** Balance carried into the period (as of startDate − 1), or the original opening balance when no start date. */
  openingBalanceMinor: bigint;
  /** Opening balance adjustment effective inside the period (0 or ±opening balance), if any. */
  openingAdjustmentMinor: bigint;
  /** Balance as of endDate (includes opening balance effective on/before endDate). */
  closingBalanceMinor: bigint;
  closingKind: BalanceKind;
  transactionCount: number;
};

type SumPair = { debitMinor: bigint; creditMinor: bigint; count: number };

async function groupSumsByParty(where: {
  partyIds: string[];
  dateLte?: string | null;
  dateLt?: string | null;
}): Promise<Map<string, SumPair>> {
  const map = new Map<string, SumPair>();
  if (where.partyIds.length === 0) return map;
  const dateFilter: Record<string, string> = {};
  if (where.dateLte) {
    dateFilter.lte = where.dateLte;
    if (where.dateLt) dateFilter.lt = where.dateLt;
  } else if (where.dateLt) {
    dateFilter.lt = where.dateLt;
  }
  const grouped = await prisma.transaction.groupBy({
    by: ['partyId', 'transactionType'],
    where: {
      deletedAt: null,
      partyId: { in: where.partyIds },
      ...(Object.keys(dateFilter).length ? { transactionDate: dateFilter } : {}),
    },
    _sum: { amountMinor: true },
    _count: { _all: true },
  });
  for (const row of grouped) {
    const current = map.get(row.partyId) ?? { debitMinor: 0n, creditMinor: 0n, count: 0 };
    const amount = row._sum.amountMinor ?? 0n;
    if (row.transactionType === 'DEBIT') current.debitMinor += amount;
    else current.creditMinor += amount;
    current.count += row._count._all;
    map.set(row.partyId, current);
  }
  return map;
}

/**
 * Compute opening, period and closing figures for a set of parties.
 * Soft-deleted transactions are always excluded. Archived parties are included
 * (party status filtering is applied by the caller when needed).
 */
export async function computePartyFinancials(params: {
  parties?: PartyFinancialInput[];
  startDate?: string | null;
  endDate?: string | null;
}): Promise<PartyFinancials[]> {
  const startDate = params.startDate ?? null;
  const endDate = params.endDate ?? null;
  const parties =
    params.parties ??
    (await prisma.party.findMany({
      orderBy: [{ partyCode: 'asc' }],
    }));
  const partyIds = parties.map((p) => p.id);
  if (partyIds.length === 0) return [];

  const [toEnd, beforeStart] = await Promise.all([
    groupSumsByParty({ partyIds, dateLte: endDate }),
    startDate ? groupSumsByParty({ partyIds, dateLt: startDate }) : Promise.resolve(new Map<string, SumPair>()),
  ]);

  return parties.map((party) => {
    const end = toEnd.get(party.id) ?? { debitMinor: 0n, creditMinor: 0n, count: 0 };
    const before = beforeStart.get(party.id) ?? { debitMinor: 0n, creditMinor: 0n, count: 0 };
    const openingMagnitude = BigInt(party.openingBalanceMinor);
    const hasOpening = openingMagnitude > 0n;
    const openingDate = party.openingBalanceDate ?? '';
    const signedOpening = signedOpeningBalance(openingMagnitude, party.openingBalanceType);
    const openingEffectiveByEnd = hasOpening && (endDate === null || openingDate <= endDate);

    const closingBalanceMinor = (openingEffectiveByEnd ? signedOpening : 0n) + end.debitMinor - end.creditMinor;

    let openingBalanceMinor: bigint;
    let periodDebitMinor: bigint;
    let periodCreditMinor: bigint;

    if (startDate) {
      const openingEffectiveBeforeStart = hasOpening && openingDate < startDate;
      openingBalanceMinor = (openingEffectiveBeforeStart ? signedOpening : 0n) + before.debitMinor - before.creditMinor;
      periodDebitMinor = end.debitMinor - before.debitMinor;
      periodCreditMinor = end.creditMinor - before.creditMinor;
    } else {
      openingBalanceMinor = openingEffectiveByEnd ? signedOpening : 0n;
      periodDebitMinor = end.debitMinor;
      periodCreditMinor = end.creditMinor;
    }

    const openingAdjustmentMinor = closingBalanceMinor - openingBalanceMinor - periodDebitMinor + periodCreditMinor;

    return {
      party,
      totalDebitToEndMinor: end.debitMinor,
      totalCreditToEndMinor: end.creditMinor,
      periodDebitMinor,
      periodCreditMinor,
      openingBalanceMinor,
      openingAdjustmentMinor,
      closingBalanceMinor,
      closingKind: classifyBalance(closingBalanceMinor).kind,
      transactionCount: end.count,
    };
  });
}

/** Sum debit/credit/count for transactions in a date range (optionally a single type). */
export async function sumTransactions(params: {
  startDate?: string | null;
  endDate?: string | null;
  transactionType?: 'DEBIT' | 'CREDIT';
  includeDeleted?: boolean;
}): Promise<{ debitMinor: bigint; creditMinor: bigint; count: number }> {
  const dateFilter: Record<string, string> = {};
  if (params.startDate) dateFilter.gte = params.startDate;
  if (params.endDate) dateFilter.lte = params.endDate;
  const grouped = await prisma.transaction.groupBy({
    by: ['transactionType'],
    where: {
      ...(params.includeDeleted ? {} : { deletedAt: null }),
      ...(params.transactionType ? { transactionType: params.transactionType } : {}),
      ...(Object.keys(dateFilter).length ? { transactionDate: dateFilter } : {}),
    },
    _sum: { amountMinor: true },
    _count: { _all: true },
  });
  let debitMinor = 0n;
  let creditMinor = 0n;
  let count = 0;
  for (const row of grouped) {
    if (row.transactionType === 'DEBIT') debitMinor += row._sum.amountMinor ?? 0n;
    else creditMinor += row._sum.amountMinor ?? 0n;
    count += row._count._all;
  }
  return { debitMinor, creditMinor, count };
}

/** Monthly debit/credit aggregation using SQLite date functions on ISO date strings. */
export async function monthlyTotals(params: {
  startDate?: string | null;
  endDate?: string | null;
  partyId?: string | null;
}): Promise<Map<string, { debitMinor: bigint; creditMinor: bigint; count: number }>> {
  const clauses: string[] = ['"deletedAt" IS NULL'];
  const args: (string | bigint)[] = [];
  if (params.startDate) {
    clauses.push('"transactionDate" >= ?');
    args.push(params.startDate);
  }
  if (params.endDate) {
    clauses.push('"transactionDate" <= ?');
    args.push(params.endDate);
  }
  if (params.partyId) {
    clauses.push('"partyId" = ?');
    args.push(params.partyId);
  }
  const sql = `SELECT substr("transactionDate", 1, 7) AS month, "transactionType" AS type, SUM("amountMinor") AS total, COUNT(*) AS count FROM "Transaction" WHERE ${clauses.join(' AND ')} GROUP BY month, type`;
  const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(sql, ...args);
  const map = new Map<string, { debitMinor: bigint; creditMinor: bigint; count: number }>();
  for (const row of rows) {
    const month = String(row.month ?? '');
    if (!month) continue;
    const current = map.get(month) ?? { debitMinor: 0n, creditMinor: 0n, count: 0 };
    const total = BigInt(typeof row.total === 'bigint' ? row.total : String(row.total ?? 0));
    const count = Number(row.count ?? 0);
    if (String(row.type) === 'DEBIT') current.debitMinor += total;
    else current.creditMinor += total;
    current.count += count;
    map.set(month, current);
  }
  return map;
}
