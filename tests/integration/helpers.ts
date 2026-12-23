import fs from 'node:fs';
import path from 'node:path';
import { expect } from 'vitest';
import { AppError } from '@/lib/errors';
import { prisma } from '@/lib/prisma';
import { partyFormSchema, type PartyFormValues } from '@/validations/party';
import { transactionFormSchema, type TransactionFormValues } from '@/validations/transaction';

export const TEST_DATABASE_URL = 'file:./data/test-integration.db';

/** Ensure tests are running against the isolated test database. */
export function assertTestDatabase(): void {
  if (process.env.DATABASE_URL !== TEST_DATABASE_URL) {
    throw new Error(
      `Refusing to run integration tests against ${process.env.DATABASE_URL ?? '(unset)'}; expected ${TEST_DATABASE_URL}.`,
    );
  }
}

/** Clear every application table in foreign-key-safe order. */
export async function resetDatabase(): Promise<void> {
  assertTestDatabase();
  await prisma.changeHistory.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.party.deleteMany();
  await prisma.sequence.deleteMany();
  await prisma.settings.deleteMany();
}

export function makeParty(overrides: Record<string, unknown> = {}): PartyFormValues {
  return partyFormSchema.parse({
    name: 'Ali Traders',
    accountType: 'CUSTOMER',
    phone: '',
    email: '',
    address: '',
    openingBalance: '0',
    openingBalanceType: 'DEBIT',
    openingBalanceDate: '',
    notes: '',
    status: 'ACTIVE',
    ...overrides,
  });
}

let idempotencyCounter = 0;

export function nextIdempotencyKey(prefix = 'test-idem'): string {
  idempotencyCounter += 1;
  return `${prefix}-${Date.now()}-${idempotencyCounter}-${Math.random().toString(36).slice(2, 8)}`;
}

export function makeTransaction(partyId: string, overrides: Record<string, unknown> = {}): TransactionFormValues {
  return transactionFormSchema.parse({
    transactionDate: '2026-01-15',
    partyId,
    transactionType: 'DEBIT',
    amount: '1000',
    description: 'Sale invoice',
    referenceNumber: '',
    paymentMethod: '',
    notes: '',
    idempotencyKey: nextIdempotencyKey(),
    ...overrides,
  });
}

/** Capture an AppError thrown by a service call and assert its status/code. */
export async function expectAppError(
  operation: () => Promise<unknown>,
  expected: { status?: number; code?: string; messageIncludes?: string } = {},
): Promise<AppError> {
  let caught: unknown;
  try {
    await operation();
  } catch (error) {
    caught = error;
  }
  if (!caught) {
    throw new Error('Expected the operation to fail with an AppError, but it succeeded.');
  }
  expect(caught).toBeInstanceOf(AppError);
  const appError = caught as AppError;
  if (expected.status !== undefined) expect(appError.status).toBe(expected.status);
  if (expected.code !== undefined) expect(appError.code).toBe(expected.code);
  if (expected.messageIncludes !== undefined) expect(appError.message).toContain(expected.messageIncludes);
  return appError;
}

export function backupDir(): string {
  return path.resolve(process.cwd(), 'backups/integration');
}

/** Snapshot filenames currently present in backups/ so tests can remove only their own files. */
export function snapshotBackupFiles(): Set<string> {
  try {
    return new Set(fs.readdirSync(backupDir()));
  } catch {
    return new Set();
  }
}

/** Remove backup files created during a test without touching pre-existing files. */
export function removeNewBackupFiles(before: Set<string>): string[] {
  const dir = backupDir();
  const removed: string[] = [];
  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return removed;
  }
  for (const name of entries) {
    if (!before.has(name)) {
      fs.rmSync(path.join(dir, name), { force: true });
      removed.push(name);
    }
  }
  return removed;
}
