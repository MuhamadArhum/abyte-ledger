import { prisma, type DbTransactionClient } from '@/lib/prisma';
import type { ChangeHistoryDTO, ChangeHistoryListResult } from '@/types';

export type HistoryEntryInput = {
  entityType: string;
  entityId: string;
  action: string;
  previousData?: unknown;
  newData?: unknown;
};

function serialise(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? v.toString() : v));
}

/**
 * Record a financial change history entry inside the caller's transaction so
 * that data changes and their audit trail commit or roll back together.
 * No user identity is recorded because the application has no authentication.
 */
export async function recordHistory(tx: DbTransactionClient, entry: HistoryEntryInput): Promise<void> {
  await tx.changeHistory.create({
    data: {
      id: crypto.randomUUID(),
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      previousData: serialise(entry.previousData),
      newData: serialise(entry.newData),
      createdAt: new Date(),
    },
  });
}

export function toChangeHistoryDTO(row: {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  previousData: string | null;
  newData: string | null;
  createdAt: Date;
}): ChangeHistoryDTO {
  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    action: row.action,
    previousData: row.previousData,
    newData: row.newData,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listChangeHistory(params: {
  page?: number;
  pageSize?: number;
  entityType?: string;
}): Promise<ChangeHistoryListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, params.pageSize ?? 20));
  const where = params.entityType && params.entityType !== 'ALL' ? { entityType: params.entityType } : {};
  const [total, rows] = await Promise.all([
    prisma.changeHistory.count({ where }),
    prisma.changeHistory.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    items: rows.map(toChangeHistoryDTO),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
