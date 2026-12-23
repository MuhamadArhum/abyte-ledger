import { buildLedger, type LedgerResult, type LedgerRow, type LedgerTransactionInput } from '@/lib/accounting';
import { badRequest, notFound } from '@/lib/errors';
import { isValidDateString } from '@/lib/dates';
import { prisma } from '@/lib/prisma';
import type { LedgerPartyDTO, LedgerResultDTO, LedgerRowDTO } from '@/types';
import type { Party } from '@/generated/prisma/client';

export const LEDGER_PAGE_SIZES = [25, 50, 100, 250] as const;

export type LedgerQuery = {
  partyId: string;
  startDate?: string | null;
  endDate?: string | null;
  search?: string;
  page?: number;
  pageSize?: number;
};

export function toLedgerPartyDTO(party: Party): LedgerPartyDTO {
  return {
    id: party.id,
    partyCode: party.partyCode,
    name: party.name,
    accountType: party.accountType as LedgerPartyDTO['accountType'],
    phone: party.phone,
    email: party.email,
    address: party.address,
    status: party.status as LedgerPartyDTO['status'],
    openingBalanceMinor: party.openingBalanceMinor.toString(),
    openingBalanceType: party.openingBalanceType as LedgerPartyDTO['openingBalanceType'],
    openingBalanceDate: party.openingBalanceDate,
  };
}

export type ComputedPartyLedger = {
  party: Party;
  ledger: LedgerResult;
  startDate: string | null;
  endDate: string | null;
};

/**
 * Compute the full ledger for a party in the given date range using the
 * centralized accounting engine. All valid (non-deleted) transactions up to the
 * end date are loaded so the period opening balance is always exact.
 */
export async function computePartyLedger(params: {
  partyId: string;
  startDate?: string | null;
  endDate?: string | null;
}): Promise<ComputedPartyLedger> {
  const startDate = params.startDate || null;
  const endDate = params.endDate || null;
  if (startDate && !isValidDateString(startDate))
    throw badRequest('Enter a valid start date.', { startDate: ['Invalid start date.'] });
  if (endDate && !isValidDateString(endDate))
    throw badRequest('Enter a valid end date.', { endDate: ['Invalid end date.'] });
  if (startDate && endDate && startDate > endDate) {
    throw badRequest('End date cannot be before start date.', { endDate: ['End date cannot be before start date.'] });
  }

  const party = await prisma.party.findUnique({ where: { id: params.partyId } });
  if (!party) throw notFound('Party not found.');

  const transactions = await prisma.transaction.findMany({
    where: {
      partyId: params.partyId,
      deletedAt: null,
      ...(endDate ? { transactionDate: { lte: endDate } } : {}),
    },
    select: {
      id: true,
      transactionNumber: true,
      transactionDate: true,
      transactionType: true,
      amountMinor: true,
      description: true,
      narration: true,
      referenceNumber: true,
      paymentMethod: true,
      notes: true,
      createdAt: true,
      deletedAt: true,
    },
  });

  const ledger = buildLedger({
    openingBalanceMinor: BigInt(party.openingBalanceMinor),
    openingBalanceType: party.openingBalanceType,
    openingBalanceDate: party.openingBalanceDate,
    transactions: transactions as LedgerTransactionInput[],
    startDate,
    endDate,
  });

  return { party, ledger, startDate, endDate };
}

function toRowDTO(row: LedgerRow, serial: number | null): LedgerRowDTO {
  return {
    kind: row.kind,
    key: row.key,
    transactionId: row.transactionId,
    date: row.date,
    transactionNumber: row.transactionNumber,
    description: row.description,
    narration: row.narration ?? null,
    serial,
    reference: row.reference,
    paymentMethod: row.paymentMethod,
    debitMinor: row.debitMinor.toString(),
    creditMinor: row.creditMinor.toString(),
    balanceMinor: row.balanceMinor.toString(),
    balanceKind: row.balanceKind,
  };
}

export function matchesLedgerSearch(row: LedgerRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [row.description, row.narration ?? '', row.transactionNumber ?? '', row.reference ?? '', row.date]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

/** Full ledger result for API/pages with optional text search and server-side pagination. */
export async function getLedger(query: LedgerQuery): Promise<LedgerResultDTO> {
  const search = (query.search ?? '').trim().slice(0, 100);
  const { party, ledger, startDate, endDate } = await computePartyLedger({
    partyId: query.partyId,
    startDate: query.startDate,
    endDate: query.endDate,
  });

  const allowedSizes = LEDGER_PAGE_SIZES as readonly number[];
  const pageSize = allowedSizes.includes(query.pageSize ?? 0) ? (query.pageSize as number) : 50;
  let serial = 0;
  const numbers = new Map(ledger.rows.map((row) => [row.key, row.kind === 'OPENING' ? null : ++serial] as const));
  const matchingRows = search ? ledger.rows.filter((row) => matchesLedgerSearch(row, search)) : ledger.rows;
  const totalRows = matchingRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
  const start = (page - 1) * pageSize;
  const pageRows = matchingRows.slice(start, start + pageSize);

  return {
    party: toLedgerPartyDTO(party),
    startDate,
    endDate,
    today: '',
    originalOpeningBalanceMinor: ledger.originalOpeningBalanceMinor.toString(),
    periodOpeningBalanceMinor: ledger.periodOpeningBalanceMinor.toString(),
    openingAdjustmentMinor: ledger.openingAdjustmentMinor.toString(),
    openingBalanceMinor: ledger.openingBalanceMinor.toString(),
    totalDebitMinor: ledger.totalDebitMinor.toString(),
    totalCreditMinor: ledger.totalCreditMinor.toString(),
    closingBalanceMinor: ledger.closingBalanceMinor.toString(),
    closingKind: ledger.closingKind.kind,
    rows: pageRows.map((row) => toRowDTO(row, numbers.get(row.key) ?? null)),
    search,
    officialRowCount: ledger.rows.length,
    totalRows,
    page,
    pageSize,
    totalPages,
    generatedAt: new Date().toISOString(),
  };
}

/** All rows matching a search (no pagination) — used by PDF/Excel exports. */
export function filterLedgerRows(ledger: LedgerResult, search?: string): LedgerRow[] {
  const q = (search ?? '').trim();
  if (!q) return ledger.rows;
  return ledger.rows.filter((row) => matchesLedgerSearch(row, q));
}
