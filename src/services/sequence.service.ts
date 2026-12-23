import type { DbTransactionClient } from '@/lib/prisma';

/**
 * Atomically increment and return the next value of a named sequence.
 * Must be called inside a database transaction; the UPDATE ... RETURNING style
 * upsert prevents duplicate identifier generation under concurrent writes.
 */
export async function nextSequenceValue(tx: DbTransactionClient, name: 'party' | 'transaction'): Promise<number> {
  const row = await tx.sequence.upsert({
    where: { name },
    create: { name, currentValue: 1 },
    update: { currentValue: { increment: 1 } },
    select: { currentValue: true },
  });
  return row.currentValue;
}

export function formatPartyCode(value: number): string {
  return `PTY-${String(value).padStart(6, '0')}`;
}

export function formatTransactionNumber(value: number): string {
  return `TRX-${String(value).padStart(6, '0')}`;
}
