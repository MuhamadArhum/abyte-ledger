import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME, ENTITY_TYPES, HISTORY_ACTIONS, MAX_BACKUP_BYTES } from '@/constants';
import { badRequest, payloadTooLarge } from '@/lib/errors';
import { fileTimestamp, getTodayInTimeZone } from '@/lib/dates';
import { companyScope, prisma, resolveDatabasePath, type DbTransactionClient } from '@/lib/prisma';
import { checkDatabaseIntegrity, createSqliteSnapshot, getDatabaseFileSize, readPragmas } from '@/lib/sqlite';
import type { DatabaseInfoDTO } from '@/types';
import { BACKUP_FORMAT, BACKUP_VERSION, validateBackupFile, type BackupFile } from '@/validations/backup';
import { getSettingsRecord } from '@/services/settings.service';
import { recordHistory } from '@/services/history.service';

export const BACKUP_DIR_NAME = 'backups';

function backupDir(): string {
  const test = process.env.DATABASE_URL?.match(/^file:\.\/data\/test-(integration|e2e)\.db$/);
  return path.resolve(process.cwd(), BACKUP_DIR_NAME, test?.[1] ?? '', test ? '' : (companyScope.getStore() ?? ''));
}

function ensureBackupDir(): string {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Build a complete, versioned JSON backup of all application data. */
export async function buildJsonBackup(): Promise<{ backup: Record<string, unknown>; filename: string }> {
  await getSettingsRecord();
  return prisma.$transaction(readBackup, { timeout: 30000 });
}

async function readBackup(tx: DbTransactionClient) {
  const settings = await tx.settings.findUniqueOrThrow({ where: { id: 'singleton' } });
  const [parties, transactions, changeHistory, sequences] = await Promise.all([
    tx.party.findMany({ orderBy: [{ partyCode: 'asc' }] }),
    tx.transaction.findMany({ orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    tx.changeHistory.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    tx.sequence.findMany({ orderBy: [{ name: 'asc' }] }),
  ]);

  const stamp = fileTimestamp(settings.timezone);
  const createdAt = new Date().toISOString();

  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt,
    createdBy: APP_NAME,
    counts: {
      parties: parties.length,
      transactions: transactions.length,
      deletedTransactions: transactions.filter((t) => t.deletedAt !== null).length,
      changeHistory: changeHistory.length,
      sequences: sequences.length,
    },
    data: {
      settings: {
        id: 'singleton',
        companyName: settings.companyName,
        companyLogo: settings.companyLogo,
        phone: settings.phone,
        email: settings.email,
        address: settings.address,
        currency: settings.currency,
        currencySymbol: settings.currencySymbol,
        dateFormat: settings.dateFormat,
        timezone: settings.timezone,
        financialYearStartMonth: settings.financialYearStartMonth,
        theme: settings.theme,
        createdAt: settings.createdAt.toISOString(),
        updatedAt: settings.updatedAt.toISOString(),
      },
      parties: parties.map((p) => ({
        id: p.id,
        partyCode: p.partyCode,
        name: p.name,
        accountType: p.accountType,
        phone: p.phone,
        email: p.email,
        address: p.address,
        openingBalanceMinor: p.openingBalanceMinor.toString(),
        openingBalanceType: p.openingBalanceType,
        openingBalanceDate: p.openingBalanceDate,
        notes: p.notes,
        status: p.status,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        transactionNumber: t.transactionNumber,
        partyId: t.partyId,
        transactionDate: t.transactionDate,
        transactionType: t.transactionType,
        amountMinor: t.amountMinor.toString(),
        description: t.description,
        narration: t.narration ?? null,
        referenceNumber: t.referenceNumber,
        paymentMethod: t.paymentMethod,
        notes: t.notes,
        idempotencyKey: t.idempotencyKey,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        deletedAt: t.deletedAt ? t.deletedAt.toISOString() : null,
      })),
      changeHistory: changeHistory.map((h) => ({
        id: h.id,
        entityType: h.entityType,
        entityId: h.entityId,
        action: h.action,
        previousData: h.previousData,
        newData: h.newData,
        createdAt: h.createdAt.toISOString(),
      })),
      sequences: sequences.map((s) => ({ name: s.name, currentValue: s.currentValue })),
    },
  };

  return { backup, filename: `abyte-ledger-backup-${stamp}.json` };
}

/** Create a temporary consistent SQLite snapshot file using VACUUM INTO. */
export async function createDatabaseSnapshot(): Promise<{
  filePath: string;
  filename: string;
  contentType: string;
}> {
  const settings = await getSettingsRecord();
  const dir = ensureBackupDir();
  const stamp = fileTimestamp(settings.timezone);
  const filename = `abyte-ledger-database-${stamp}.db`;
  const filePath = path.join(dir, `snapshot-${crypto.randomUUID()}.db`);
  await createSqliteSnapshot(prisma, filePath);
  return { filePath, filename, contentType: 'application/vnd.sqlite3' };
}

/** Persist a safety JSON backup on disk before destructive restores. */
async function writeSafetyBackup(tx: DbTransactionClient): Promise<string> {
  const dir = ensureBackupDir();
  const { backup, filename: source } = await readBackup(tx);
  const name = source.replace('ledger-backup', 'ledger-pre-restore');
  const filename = fs.existsSync(path.join(dir, name))
    ? name.replace('.json', '-' + crypto.randomUUID() + '.json')
    : name;
  fs.writeFileSync(path.join(dir, filename), JSON.stringify(backup), { flag: 'wx', mode: 0o600, flush: true });
  return filename;
}

const CHUNK_SIZE = 50;

async function createInChunks<T>(rows: T[], create: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    await create(rows.slice(i, i + CHUNK_SIZE));
  }
}

export type RestoreSummary = {
  parties: number;
  transactions: number;
  deletedTransactions: number;
  changeHistory: number;
  sequences: number;
  safetyBackupFile: string | null;
  integrityOk: boolean;
};

/**
 * Restore a complete JSON backup atomically:
 *  1. validate structure, amounts, identifiers, references and sequences
 *  2. write a safety backup of the current data
 *  3. replace all data in a single database transaction (rolled back on any error)
 *  4. verify SQLite integrity before committing
 */
export async function restoreJsonBackup(input: unknown): Promise<RestoreSummary> {
  const validation = validateBackupFile(input);
  if (!validation.ok) {
    throw badRequest('The backup file failed validation and was not restored.', { backup: validation.errors });
  }
  const backup: BackupFile = validation.backup;

  await getSettingsRecord();
  const derivedPartySeq = backup.data.parties.reduce((max, p) => Math.max(max, Number(p.partyCode.slice(4)) || 0), 0);
  const derivedTxnSeq = backup.data.transactions.reduce(
    (max, t) => Math.max(max, Number(t.transactionNumber.slice(4)) || 0),
    0,
  );
  const seqMap = new Map(backup.data.sequences.map((s) => [s.name, s.currentValue]));
  const partySequence = Math.max(seqMap.get('party') ?? 0, derivedPartySeq);
  const transactionSequence = Math.max(seqMap.get('transaction') ?? 0, derivedTxnSeq);

  const restoredAt = new Date();

  const result = await prisma.$transaction(
    async (tx: DbTransactionClient) => {
      const safetyFile = await writeSafetyBackup(tx);
      // Delete in FK-safe order.
      await tx.changeHistory.deleteMany();
      await tx.transaction.deleteMany();
      await tx.party.deleteMany();
      await tx.sequence.deleteMany();
      await tx.settings.deleteMany();

      const s = backup.data.settings;
      await tx.settings.create({
        data: {
          id: 'singleton',
          companyName: s.companyName,
          companyLogo: s.companyLogo,
          phone: s.phone,
          email: s.email,
          address: s.address,
          currency: s.currency,
          currencySymbol: s.currencySymbol,
          dateFormat: s.dateFormat,
          timezone: s.timezone,
          financialYearStartMonth: s.financialYearStartMonth,
          theme: s.theme,
          createdAt: new Date(s.createdAt),
          updatedAt: new Date(s.updatedAt),
        },
      });

      await createInChunks(backup.data.parties, (chunk) =>
        tx.party.createMany({
          data: chunk.map((p) => ({
            id: p.id,
            partyCode: p.partyCode,
            name: p.name,
            accountType: p.accountType,
            phone: p.phone,
            email: p.email,
            address: p.address,
            openingBalanceMinor: BigInt(p.openingBalanceMinor),
            openingBalanceType: p.openingBalanceType,
            openingBalanceDate: p.openingBalanceDate,
            notes: p.notes,
            status: p.status,
            createdAt: new Date(p.createdAt),
            updatedAt: new Date(p.updatedAt),
          })),
        }),
      );

      await createInChunks(backup.data.transactions, (chunk) =>
        tx.transaction.createMany({
          data: chunk.map((t) => ({
            id: t.id,
            transactionNumber: t.transactionNumber,
            partyId: t.partyId,
            transactionDate: t.transactionDate,
            transactionType: t.transactionType,
            amountMinor: BigInt(t.amountMinor),
            description: t.description,
            narration: t.narration ?? null,
            referenceNumber: t.referenceNumber,
            paymentMethod: t.paymentMethod,
            notes: t.notes,
            idempotencyKey: t.idempotencyKey,
            createdAt: new Date(t.createdAt),
            updatedAt: new Date(t.updatedAt),
            deletedAt: t.deletedAt ? new Date(t.deletedAt) : null,
          })),
        }),
      );

      await createInChunks(backup.data.changeHistory, (chunk) =>
        tx.changeHistory.createMany({
          data: chunk.map((h) => ({
            id: h.id,
            entityType: h.entityType,
            entityId: h.entityId,
            action: h.action,
            previousData: h.previousData,
            newData: h.newData,
            createdAt: new Date(h.createdAt),
          })),
        }),
      );

      await tx.sequence.createMany({
        data: [
          { name: 'party', currentValue: partySequence },
          { name: 'transaction', currentValue: transactionSequence },
        ],
      });

      await recordHistory(tx, {
        entityType: ENTITY_TYPES.BACKUP,
        entityId: 'restore',
        action: HISTORY_ACTIONS.IMPORT,
        previousData: { safetyBackupFile: safetyFile },
        newData: {
          source: 'json-backup',
          backupCreatedAt: backup.createdAt,
          backupVersion: backup.version,
          parties: backup.data.parties.length,
          transactions: backup.data.transactions.length,
          restoredAt: restoredAt.toISOString(),
        },
      });

      // Verify referential integrity and expected counts before committing.
      if (!(await checkDatabaseIntegrity(tx)).ok) {
        throw new Error('Foreign key verification failed after restore.');
      }
      const partyCount = await tx.party.count();
      const txnCount = await tx.transaction.count();
      if (partyCount !== backup.data.parties.length || txnCount !== backup.data.transactions.length) {
        throw new Error('Row count verification failed after restore.');
      }

      return {
        safetyBackupFile: safetyFile,
        parties: partyCount,
        transactions: txnCount,
        deletedTransactions: backup.data.transactions.filter((t) => t.deletedAt !== null).length,
        changeHistory: await tx.changeHistory.count(),
        sequences: 2,
      };
    },
    { timeout: 120_000, maxWait: 15_000 },
  );

  return {
    ...result,
    integrityOk: true,
  };
}

export async function getDatabaseInfo(): Promise<DatabaseInfoDTO> {
  const dbPath = resolveDatabasePath();
  const [
    pragmas,
    integrity,
    parties,
    activeParties,
    archivedParties,
    transactions,
    deletedTransactions,
    changeHistory,
    sequences,
    migrations,
  ] = await Promise.all([
    readPragmas(prisma),
    checkDatabaseIntegrity(prisma),
    prisma.party.count(),
    prisma.party.count({ where: { status: 'ACTIVE' } }),
    prisma.party.count({ where: { status: 'ARCHIVED' } }),
    prisma.transaction.count(),
    prisma.transaction.count({ where: { deletedAt: { not: null } } }),
    prisma.changeHistory.count(),
    prisma.sequence.findMany({ orderBy: [{ name: 'asc' }] }),
    prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(
      'SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1',
    ),
  ]);
  const sizes = getDatabaseFileSize(dbPath);
  return {
    fileName: path.basename(dbPath),
    mainBytes: sizes.mainBytes,
    walBytes: sizes.walBytes,
    totalBytes: sizes.totalBytes,
    journalMode: pragmas.journalMode,
    foreignKeys: pragmas.foreignKeys,
    busyTimeoutMs: pragmas.busyTimeoutMs,
    synchronous: pragmas.synchronous,
    counts: {
      parties,
      activeParties,
      archivedParties,
      transactions,
      deletedTransactions,
      changeHistory,
    },
    sequences: sequences.map((s) => ({ name: s.name, currentValue: s.currentValue })),
    schemaVersion: migrations.length > 0 ? String(migrations[0].migration_name ?? '') : null,
    integrityOk: integrity.ok,
    serverTime: new Date().toISOString(),
  };
}

export function assertBackupSize(text: string): void {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_BACKUP_BYTES) {
    throw payloadTooLarge(`Backup file is too large (maximum ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB).`);
  }
}

export { getTodayInTimeZone };
