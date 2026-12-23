import { ENTITY_TYPES, HISTORY_ACTIONS } from '@/constants';
import { ACCOUNTING_MESSAGES } from '@/constants/accounting';
import { badRequest, conflict, notFound } from '@/lib/errors';
import { entryFilter } from './entry-filter';
import { prisma } from '@/lib/prisma';
import type { TransactionDTO, TransactionListResult } from '@/types';
import {
  transactionFormToRecord,
  transactionUpdateToRecord,
  type TransactionFormValues,
  type TransactionListQuery,
  type TransactionUpdateValues,
} from '@/validations/transaction';
import { recordHistory } from '@/services/history.service';
import { formatTransactionNumber, nextSequenceValue } from '@/services/sequence.service';
import type { Party, Transaction } from '@/generated/prisma/client';

type TransactionWithParty = Transaction & {
  party: Pick<Party, 'id' | 'partyCode' | 'name' | 'status'>;
};

const PARTY_SELECT = { id: true, partyCode: true, name: true, status: true } as const;

export function serializeTransaction(txn: Transaction | TransactionWithParty) {
  return {
    id: txn.id,
    transactionNumber: txn.transactionNumber,
    partyId: txn.partyId,
    transactionDate: txn.transactionDate,
    transactionType: txn.transactionType,
    amountMinor: txn.amountMinor.toString(),
    description: txn.description,
    narration: txn.narration ?? null,
    referenceNumber: txn.referenceNumber,
    paymentMethod: txn.paymentMethod,
    notes: txn.notes,
    createdAt: txn.createdAt.toISOString(),
    updatedAt: txn.updatedAt.toISOString(),
    deletedAt: txn.deletedAt ? txn.deletedAt.toISOString() : null,
  };
}

export function toTransactionDTO(txn: TransactionWithParty): TransactionDTO {
  return {
    id: txn.id,
    transactionNumber: txn.transactionNumber,
    partyId: txn.partyId,
    transactionDate: txn.transactionDate,
    transactionType: txn.transactionType as TransactionDTO['transactionType'],
    amountMinor: txn.amountMinor.toString(),
    description: txn.description,
    narration: txn.narration ?? null,
    referenceNumber: txn.referenceNumber,
    paymentMethod: (txn.paymentMethod as TransactionDTO['paymentMethod']) ?? null,
    notes: txn.notes,
    idempotencyKey: txn.idempotencyKey,
    createdAt: txn.createdAt.toISOString(),
    updatedAt: txn.updatedAt.toISOString(),
    deletedAt: txn.deletedAt ? txn.deletedAt.toISOString() : null,
    party: {
      id: txn.party.id,
      partyCode: txn.party.partyCode,
      name: txn.party.name,
      status: txn.party.status as TransactionDTO['party']['status'],
    },
  };
}

function prismaErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return null;
}

export async function listTransactions(query: TransactionListQuery): Promise<TransactionListResult> {
  const where: Record<string, unknown> = {};
  if (query.view === 'active') where.deletedAt = null;
  else if (query.view === 'deleted') where.deletedAt = { not: null };

  if (query.partyId !== 'ALL') where.partyId = query.partyId;
  if (query.type !== 'ALL') where.transactionType = query.type;
  if (query.paymentMethod !== 'ALL') where.paymentMethod = query.paymentMethod;
  if (query.startDate || query.endDate) {
    const dateFilter: Record<string, string> = {};
    if (query.startDate) dateFilter.gte = query.startDate;
    if (query.endDate) dateFilter.lte = query.endDate;
    where.transactionDate = dateFilter;
  }
  Object.assign(where, entryFilter(query));
  const dir = query.sortDir === 'desc' ? 'desc' : 'asc';
  type OrderBy = Record<string, unknown>;
  let orderBy: OrderBy[];
  switch (query.sortBy) {
    case 'transactionNumber':
      orderBy = [{ transactionNumber: dir }, { id: dir }];
      break;
    case 'partyName':
      orderBy = [{ party: { name: dir } }, { transactionDate: 'desc' }, { id: 'desc' }];
      break;
    case 'amount':
      orderBy = [{ amountMinor: dir }, { id: dir }];
      break;
    case 'createdAt':
      orderBy = [{ createdAt: dir }, { id: dir }];
      break;
    case 'paymentMethod':
      orderBy = [{ paymentMethod: dir }, { transactionDate: 'desc' }, { id: 'desc' }];
      break;
    case 'transactionDate':
    default:
      orderBy = [{ transactionDate: dir }, { createdAt: dir }, { id: dir }];
      break;
  }

  const [total, rows, grouped] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      include: { party: { select: PARTY_SELECT } },
      orderBy,
      skip: (Math.max(1, query.page) - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.transaction.groupBy({
      by: ['transactionType'],
      where,
      _sum: { amountMinor: true },
      _count: { _all: true },
    }),
  ]);

  let debit = 0n;
  let credit = 0n;
  let count = 0;
  for (const g of grouped) {
    if (g.transactionType === 'DEBIT') debit += g._sum.amountMinor ?? 0n;
    else credit += g._sum.amountMinor ?? 0n;
    count += g._count._all;
  }

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));

  return {
    items: rows.map((row) => toTransactionDTO(row as TransactionWithParty)),
    total,
    page: Math.min(Math.max(1, query.page), totalPages),
    pageSize: query.pageSize,
    totalPages,
    totals: { debitMinor: debit.toString(), creditMinor: credit.toString(), count },
  };
}

export async function getTransaction(id: string): Promise<TransactionDTO | null> {
  const txn = await prisma.transaction.findUnique({
    where: { id },
    include: { party: { select: PARTY_SELECT } },
  });
  if (!txn) return null;
  return toTransactionDTO(txn as TransactionWithParty);
}

export async function requireTransaction(id: string): Promise<TransactionDTO> {
  const txn = await getTransaction(id);
  if (!txn) throw notFound('Transaction not found.');
  return txn;
}

function assertTransactionDateAllowed(party: Party, transactionDate: string) {
  const opening = BigInt(party.openingBalanceMinor);
  if (opening > 0n && party.openingBalanceDate && transactionDate < party.openingBalanceDate) {
    throw badRequest(
      `Transaction date cannot be earlier than the party's opening balance date (${party.openingBalanceDate}).`,
      { transactionDate: [ACCOUNTING_MESSAGES.transactionBeforeOpening] },
    );
  }
}

/**
 * Create a transaction with server-side idempotency protection.
 * If a transaction with the same idempotencyKey already exists (e.g. a retried
 * or double-submitted request), the existing transaction is returned instead
 * of creating a duplicate.
 */
export async function createTransaction(
  values: TransactionFormValues,
): Promise<{ transaction: TransactionDTO; created: boolean }> {
  const record = transactionFormToRecord(values);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.transaction.findUnique({
        where: { idempotencyKey: record.idempotencyKey },
        include: { party: { select: PARTY_SELECT } },
      });
      if (existing) {
        return { txn: existing as TransactionWithParty, created: false };
      }

      const party = await tx.party.findUnique({ where: { id: record.partyId } });
      if (!party) {
        throw badRequest('The selected party does not exist.', { partyId: ['Select a valid party.'] });
      }
      if (party.status !== 'ACTIVE') {
        throw conflict(ACCOUNTING_MESSAGES.partyArchived, 'PARTY_ARCHIVED');
      }
      assertTransactionDateAllowed(party, record.transactionDate);

      const seq = await nextSequenceValue(tx, 'transaction');
      const created = await tx.transaction.create({
        data: {
          id: crypto.randomUUID(),
          transactionNumber: formatTransactionNumber(seq),
          ...record,
        },
        include: { party: { select: PARTY_SELECT } },
      });
      await recordHistory(tx, {
        entityType: ENTITY_TYPES.TRANSACTION,
        entityId: created.id,
        action: HISTORY_ACTIONS.CREATE,
        newData: serializeTransaction(created),
      });
      return { txn: created as TransactionWithParty, created: true };
    });

    return { transaction: toTransactionDTO(result.txn), created: result.created };
  } catch (error) {
    // Concurrent duplicate submission: unique constraint on idempotencyKey.
    if (prismaErrorCode(error) === 'P2002') {
      const existing = await prisma.transaction.findUnique({
        where: { idempotencyKey: record.idempotencyKey },
        include: { party: { select: PARTY_SELECT } },
      });
      if (existing) {
        return { transaction: toTransactionDTO(existing as TransactionWithParty), created: false };
      }
    }
    throw error;
  }
}

export async function updateTransaction(id: string, values: TransactionUpdateValues): Promise<TransactionDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({ where: { id }, include: { party: { select: PARTY_SELECT } } });
    if (!existing) throw notFound('Transaction not found.');
    if (existing.deletedAt) {
      throw conflict('Deleted transactions cannot be edited. Restore the transaction first.', 'TRANSACTION_DELETED');
    }
    const record = transactionUpdateToRecord(values);

    const targetParty = await tx.party.findUnique({ where: { id: record.partyId } });
    if (!targetParty) {
      throw badRequest('The selected party does not exist.', { partyId: ['Select a valid party.'] });
    }
    if (targetParty.id !== existing.partyId && targetParty.status !== 'ACTIVE') {
      throw conflict(ACCOUNTING_MESSAGES.partyArchived, 'PARTY_ARCHIVED');
    }
    assertTransactionDateAllowed(targetParty, record.transactionDate);

    const txn = await tx.transaction.update({
      where: { id },
      data: record,
      include: { party: { select: PARTY_SELECT } },
    });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.TRANSACTION,
      entityId: txn.id,
      action: HISTORY_ACTIONS.UPDATE,
      previousData: serializeTransaction(existing),
      newData: serializeTransaction(txn),
    });
    return txn;
  });

  return toTransactionDTO(updated as TransactionWithParty);
}

/** Soft-delete a transaction. The record is retained and excluded from all calculations. */
export async function softDeleteTransaction(id: string): Promise<TransactionDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({ where: { id }, include: { party: { select: PARTY_SELECT } } });
    if (!existing) throw notFound('Transaction not found.');
    if (existing.deletedAt) {
      return existing;
    }
    const deletedAt = new Date();

    const txn = await tx.transaction.update({
      where: { id },
      data: { deletedAt },
      include: { party: { select: PARTY_SELECT } },
    });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.TRANSACTION,
      entityId: txn.id,
      action: HISTORY_ACTIONS.DELETE,
      previousData: serializeTransaction(existing),
      newData: serializeTransaction(txn),
    });
    return txn;
  });
  return toTransactionDTO(updated as TransactionWithParty);
}

/** Restore a soft-deleted transaction after re-validating its party and opening balance date. */
export async function restoreTransaction(id: string): Promise<TransactionDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({ where: { id }, include: { party: { select: PARTY_SELECT } } });
    if (!existing) throw notFound('Transaction not found.');
    if (!existing.deletedAt) {
      return existing;
    }

    const party = await tx.party.findUnique({ where: { id: existing.partyId } });
    if (!party) throw notFound('The transaction’s party no longer exists.');
    assertTransactionDateAllowed(party, existing.transactionDate);

    const txn = await tx.transaction.update({
      where: { id },
      data: { deletedAt: null },
      include: { party: { select: PARTY_SELECT } },
    });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.TRANSACTION,
      entityId: txn.id,
      action: HISTORY_ACTIONS.RESTORE,
      previousData: serializeTransaction(existing),
      newData: serializeTransaction(txn),
    });
    return txn;
  });
  return toTransactionDTO(updated as TransactionWithParty);
}

/** Latest active transaction of a party before a given date (helper for ledgers/tests). */
export async function getEarliestTransactionDate(partyId: string): Promise<string | null> {
  const txn = await prisma.transaction.findFirst({
    where: { partyId, deletedAt: null },
    orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { transactionDate: true },
  });
  return txn?.transactionDate ?? null;
}
