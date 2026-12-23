import { parseAmountToMinor } from '@/lib/money';
import type { Prisma } from '@/generated/prisma/client';
export function entryFilter(query: { q?: string; minAmount?: string; maxAmount?: string }) {
  const where: Prisma.TransactionWhereInput = {};
  if (query.minAmount || query.maxAmount) {
    const amountFilter: Record<string, bigint> = {};
    if (query.minAmount) {
      const min = parseAmountToMinor(query.minAmount, { allowZero: true });
      if (min.ok) amountFilter.gte = min.value;
    }
    if (query.maxAmount) {
      const max = parseAmountToMinor(query.maxAmount, { allowZero: true });
      if (max.ok) amountFilter.lte = max.value;
    }
    where.amountMinor = amountFilter;
  }
  const q = query.q?.trim();
  if (q) {
    where.OR = [
      { transactionNumber: { contains: q } },
      { narration: { contains: q } },
      { description: { contains: q } },
      { referenceNumber: { contains: q } },
      { notes: { contains: q } },
      { party: { name: { contains: q } } },
      { party: { partyCode: { contains: q } } },
    ];
  }

  return where;
}
