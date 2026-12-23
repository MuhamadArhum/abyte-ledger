import { ENTITY_TYPES, HISTORY_ACTIONS } from '@/constants';
import { ACCOUNTING_MESSAGES } from '@/constants/accounting';
import { classifyBalance, currentBalance } from '@/lib/accounting';
import { badRequest, conflict, notFound } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import type { PartyDTO, PartyListResult, PartyOptionDTO } from '@/types';
import { partyFormToRecord, type PartyFormValues, type PartyListQuery } from '@/validations/party';
import { recordHistory } from '@/services/history.service';
import { formatPartyCode, nextSequenceValue } from '@/services/sequence.service';
import type { Party } from '@/generated/prisma/client';

type Sums = { debitMinor: bigint; creditMinor: bigint; count: number };

const EMPTY_SUMS: Sums = { debitMinor: 0n, creditMinor: 0n, count: 0 };

export function serializeParty(party: Party) {
  return {
    id: party.id,
    partyCode: party.partyCode,
    name: party.name,
    accountType: party.accountType,
    phone: party.phone,
    email: party.email,
    address: party.address,
    openingBalanceMinor: party.openingBalanceMinor.toString(),
    openingBalanceType: party.openingBalanceType,
    openingBalanceDate: party.openingBalanceDate,
    notes: party.notes,
    status: party.status,
  };
}

export function computePartyBalance(
  party: Party,
  debitMinor: bigint,
  creditMinor: bigint,
): { balanceMinor: bigint; balanceKind: PartyDTO['balanceKind'] } {
  const balanceMinor = currentBalance(
    {
      openingBalanceMinor: BigInt(party.openingBalanceMinor),
      openingBalanceType: party.openingBalanceType,
      openingBalanceDate: party.openingBalanceDate,
    },
    debitMinor,
    creditMinor,
  );
  return { balanceMinor, balanceKind: classifyBalance(balanceMinor).kind };
}

export function toPartyDTO(party: Party, sums: Sums = EMPTY_SUMS): PartyDTO {
  const { balanceMinor, balanceKind } = computePartyBalance(party, sums.debitMinor, sums.creditMinor);
  return {
    id: party.id,
    partyCode: party.partyCode,
    name: party.name,
    accountType: party.accountType as PartyDTO['accountType'],
    phone: party.phone,
    email: party.email,
    address: party.address,
    openingBalanceMinor: party.openingBalanceMinor.toString(),
    openingBalanceType: party.openingBalanceType as PartyDTO['openingBalanceType'],
    openingBalanceDate: party.openingBalanceDate,
    notes: party.notes,
    status: party.status as PartyDTO['status'],
    createdAt: party.createdAt.toISOString(),
    updatedAt: party.updatedAt.toISOString(),
    totalDebitMinor: sums.debitMinor.toString(),
    totalCreditMinor: sums.creditMinor.toString(),
    balanceMinor: balanceMinor.toString(),
    balanceKind,
    transactionCount: sums.count,
  };
}

async function loadSumsByParty(partyIds: string[]): Promise<Map<string, Sums>> {
  const map = new Map<string, Sums>();
  if (partyIds.length === 0) return map;
  const grouped = await prisma.transaction.groupBy({
    by: ['partyId', 'transactionType'],
    where: { deletedAt: null, partyId: { in: partyIds } },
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

function compareStrings(a: string | null, b: string | null): number {
  return (a ?? '').localeCompare(b ?? '', undefined, { sensitivity: 'base', numeric: true });
}

function compareBigInt(a: bigint, b: bigint): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export async function listParties(query: PartyListQuery): Promise<PartyListResult> {
  const where: Record<string, unknown> = {};
  if (query.status !== 'ALL') where.status = query.status;
  if (query.accountType !== 'ALL') where.accountType = query.accountType;
  const q = query.q.trim();
  if (q) {
    where.OR = [{ name: { contains: q } }, { partyCode: { contains: q } }, { phone: { contains: q } }];
  }

  const parties = await prisma.party.findMany({
    where,
    orderBy: [{ partyCode: 'asc' }],
  });
  const sumsMap = await loadSumsByParty(parties.map((p) => p.id));

  type Row = { party: Party; dto: PartyDTO; debit: bigint; credit: bigint; balance: bigint };
  let rows: Row[] = parties.map((party) => {
    const sums = sumsMap.get(party.id) ?? EMPTY_SUMS;
    const dto = toPartyDTO(party, sums);
    return { party, dto, debit: sums.debitMinor, credit: sums.creditMinor, balance: BigInt(dto.balanceMinor) };
  });

  if (query.balance !== 'ALL') {
    rows = rows.filter((row) => row.dto.balanceKind === query.balance);
  }

  const dir = query.sortDir === 'desc' ? -1 : 1;
  const sortBy = query.sortBy;
  rows.sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case 'name':
        cmp = compareStrings(a.party.name, b.party.name);
        break;
      case 'accountType':
        cmp = compareStrings(a.party.accountType, b.party.accountType);
        break;
      case 'phone':
        cmp = compareStrings(a.party.phone, b.party.phone);
        break;
      case 'totalDebit':
        cmp = compareBigInt(a.debit, b.debit);
        break;
      case 'totalCredit':
        cmp = compareBigInt(a.credit, b.credit);
        break;
      case 'balance':
        cmp = compareBigInt(a.balance, b.balance);
        break;
      case 'status':
        cmp = compareStrings(a.party.status, b.party.status);
        break;
      case 'createdAt':
        cmp = a.party.createdAt.getTime() - b.party.createdAt.getTime();
        break;
      case 'partyCode':
      default:
        cmp = compareStrings(a.party.partyCode, b.party.partyCode);
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return compareStrings(a.party.partyCode, b.party.partyCode);
  });

  const total = rows.length;
  const pageSize = query.pageSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, query.page), totalPages);
  const start = (page - 1) * pageSize;
  const items = rows.slice(start, start + pageSize).map((row) => row.dto);

  return { items, total, page, pageSize, totalPages };
}

export async function getParty(id: string): Promise<PartyDTO | null> {
  const party = await prisma.party.findUnique({ where: { id } });
  if (!party) return null;
  const sumsMap = await loadSumsByParty([id]);
  return toPartyDTO(party, sumsMap.get(id) ?? EMPTY_SUMS);
}

export async function requireParty(id: string): Promise<PartyDTO> {
  const party = await getParty(id);
  if (!party) throw notFound('Party not found.');
  return party;
}

export async function getPartyOptions(params: {
  q?: string;
  includeArchived?: boolean;
  limit?: number;
}): Promise<PartyOptionDTO[]> {
  const where: Record<string, unknown> = {};
  if (!params.includeArchived) where.status = 'ACTIVE';
  const q = params.q?.trim();
  if (q) {
    where.OR = [{ name: { contains: q } }, { partyCode: { contains: q } }, { phone: { contains: q } }];
  }
  const parties = await prisma.party.findMany({
    where,
    orderBy: [{ name: 'asc' }, { partyCode: 'asc' }],
    take: Math.min(Math.max(params.limit ?? 30, 1), 100),
  });
  const sumsMap = await loadSumsByParty(parties.map((p) => p.id));
  return parties.map((party) => {
    const { balanceMinor, balanceKind } = computePartyBalance(
      party,
      sumsMap.get(party.id)?.debitMinor ?? 0n,
      sumsMap.get(party.id)?.creditMinor ?? 0n,
    );
    return {
      id: party.id,
      partyCode: party.partyCode,
      name: party.name,
      accountType: party.accountType as PartyOptionDTO['accountType'],
      status: party.status as PartyOptionDTO['status'],
      balanceMinor: balanceMinor.toString(),
      balanceKind,
    };
  });
}

/** Build a DTO including live transaction sums so balances are always accurate. */
async function withSums(party: Party): Promise<PartyDTO> {
  const sumsMap = await loadSumsByParty([party.id]);
  return toPartyDTO(party, sumsMap.get(party.id) ?? EMPTY_SUMS);
}

export async function createParty(values: PartyFormValues): Promise<PartyDTO> {
  const record = partyFormToRecord(values);
  const created = await prisma.$transaction(async (tx) => {
    const seq = await nextSequenceValue(tx, 'party');
    const party = await tx.party.create({
      data: {
        id: crypto.randomUUID(),
        partyCode: formatPartyCode(seq),
        ...record,
      },
    });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.PARTY,
      entityId: party.id,
      action: HISTORY_ACTIONS.CREATE,
      newData: serializeParty(party),
    });
    return party;
  });
  return withSums(created);
}

const OPENING_DATE_AFTER_TXN_MESSAGE =
  'The opening balance date cannot be after an existing transaction date. Adjust the transaction dates first.';

export async function updateParty(id: string, values: PartyFormValues): Promise<PartyDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.party.findUnique({ where: { id } });
    if (!existing) throw notFound('Party not found.');
    const record = partyFormToRecord(values);

    if (record.openingBalanceMinor > 0n && record.openingBalanceDate) {
      const earliest = await tx.transaction.findFirst({
        where: { partyId: id, deletedAt: null },
        orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { transactionDate: true, transactionNumber: true },
      });
      if (earliest && earliest.transactionDate < record.openingBalanceDate) {
        throw badRequest(
          `Opening balance date cannot be later than the earliest transaction date (${earliest.transactionDate}).`,
          { openingBalanceDate: [OPENING_DATE_AFTER_TXN_MESSAGE] },
        );
      }
    }

    const party = await tx.party.update({ where: { id }, data: record });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.PARTY,
      entityId: party.id,
      action: HISTORY_ACTIONS.UPDATE,
      previousData: serializeParty(existing),
      newData: serializeParty(party),
    });
    return party;
  });

  return withSums(updated);
}

export async function archiveParty(id: string): Promise<PartyDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.party.findUnique({ where: { id } });
    if (!existing) throw notFound('Party not found.');
    if (existing.status === 'ARCHIVED') return existing;

    const party = await tx.party.update({ where: { id }, data: { status: 'ARCHIVED' } });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.PARTY,
      entityId: party.id,
      action: HISTORY_ACTIONS.ARCHIVE,
      previousData: serializeParty(existing),
      newData: serializeParty(party),
    });
    return party;
  });
  return withSums(updated);
}

export async function restoreParty(id: string): Promise<PartyDTO> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.party.findUnique({ where: { id } });
    if (!existing) throw notFound('Party not found.');
    if (existing.status === 'ACTIVE') return existing;

    const party = await tx.party.update({ where: { id }, data: { status: 'ACTIVE' } });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.PARTY,
      entityId: party.id,
      action: HISTORY_ACTIONS.UNARCHIVE,
      previousData: serializeParty(existing),
      newData: serializeParty(party),
    });
    return party;
  });
  return withSums(updated);
}

export async function deleteParty(id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.party.findUnique({ where: { id } });
    if (!existing) throw notFound('Party not found.');

    const transactionCount = await tx.transaction.count({ where: { partyId: id } });
    if (transactionCount > 0) {
      throw conflict(ACCOUNTING_MESSAGES.partyHasTransactions, 'PARTY_HAS_TRANSACTIONS');
    }
    if (BigInt(existing.openingBalanceMinor) !== 0n) {
      throw conflict(ACCOUNTING_MESSAGES.partyHasOpeningBalance, 'PARTY_HAS_OPENING_BALANCE');
    }

    await tx.party.delete({ where: { id } });
    await recordHistory(tx, {
      entityType: ENTITY_TYPES.PARTY,
      entityId: id,
      action: HISTORY_ACTIONS.DELETE,
      previousData: serializeParty(existing),
    });
  });
}

/** Returns parties with their opening/period/closing figures for reports. */
export async function listAllPartiesForReports(filter?: { accountType?: string; status?: string }): Promise<Party[]> {
  const where: Record<string, unknown> = {};
  if (filter?.accountType && filter.accountType !== 'ALL') where.accountType = filter.accountType;
  if (filter?.status && filter.status !== 'ALL') where.status = filter.status;
  return prisma.party.findMany({ where, orderBy: [{ partyCode: 'asc' }] });
}
