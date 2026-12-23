import fs from 'node:fs';
import { vi, afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma, disconnectPrisma } from '@/lib/prisma';
import { validateBackupFile } from '@/validations/backup';
import { settingsUpdateSchema } from '@/validations/settings';
import { getSettings, hasFinancialRecords, setCompanyLogo, updateSettings } from '@/services/settings.service';
import {
  assertBackupSize,
  buildJsonBackup,
  createDatabaseSnapshot,
  getDatabaseInfo,
  restoreJsonBackup,
} from '@/services/backup.service';
import { createParty, getParty } from '@/services/party.service';
import { createTransaction, softDeleteTransaction } from '@/services/transaction.service';
import { listChangeHistory } from '@/services/history.service';
import {
  backupDir,
  expectAppError,
  makeParty,
  makeTransaction,
  removeNewBackupFiles,
  resetDatabase,
  snapshotBackupFiles,
} from './helpers';

let backupsBefore: Set<string>;

beforeEach(async () => {
  await resetDatabase();
  backupsBefore = snapshotBackupFiles();
});

afterEach(() => {
  removeNewBackupFiles(backupsBefore);
});

afterAll(async () => {
  await disconnectPrisma();
});

function settingsInput(overrides: Record<string, unknown> = {}) {
  return settingsUpdateSchema.parse({
    companyName: 'Abyte Ledger',
    phone: '',
    email: '',
    address: '',
    currency: 'PKR',
    currencySymbol: 'Rs.',
    dateFormat: 'DD-MM-YYYY',
    timezone: 'Asia/Karachi',
    financialYearStartMonth: 7,
    theme: 'SYSTEM',
    ...overrides,
  });
}

describe('settings', () => {
  it('creates default settings on first read and updates them with audit history', async () => {
    expect(await hasFinancialRecords()).toBe(false);
    const defaults = await getSettings();
    expect(defaults).toMatchObject({
      id: 'singleton',
      companyName: 'Abyte Ledger',
      companyLogo: null,
      currency: 'PKR',
      currencySymbol: 'Rs.',
      dateFormat: 'DD-MM-YYYY',
      timezone: 'Asia/Karachi',
      financialYearStartMonth: 7,
      theme: 'SYSTEM',
      hasFinancialRecords: false,
    });

    const updated = await updateSettings(
      settingsInput({
        companyName: '  AbyteSol Traders  ',
        phone: ' 03001234567 ',
        email: 'info@abytesol.com',
        address: 'Karachi, Pakistan',
        dateFormat: 'YYYY-MM-DD',
        timezone: 'Asia/Dubai',
        financialYearStartMonth: 1,
        theme: 'DARK',
      }),
    );
    expect(updated).toMatchObject({
      companyName: 'AbyteSol Traders',
      phone: '03001234567',
      email: 'info@abytesol.com',
      address: 'Karachi, Pakistan',
      dateFormat: 'YYYY-MM-DD',
      timezone: 'Asia/Dubai',
      financialYearStartMonth: 1,
      theme: 'DARK',
    });

    const history = await listChangeHistory({ entityType: 'SETTINGS', page: 1, pageSize: 20 });
    expect(history.total).toBe(1);
    expect(history.items[0].action).toBe('SETTINGS_UPDATE');
    expect(history.items[0].newData).toContain('AbyteSol Traders');
  });

  it('allows currency changes without confirmation when no financial records exist', async () => {
    await getSettings();
    const updated = await updateSettings(settingsInput({ currency: 'usd', currencySymbol: '$' }));
    expect(updated.currency).toBe('USD');
    expect(updated.currencySymbol).toBe('$');
  });

  it('requires explicit confirmation to change currency once financial records exist', async () => {
    await getSettings();
    await createParty(makeParty({ name: 'Existing Party' }));
    expect(await hasFinancialRecords()).toBe(true);

    const settings = await getSettings();
    expect(settings.hasFinancialRecords).toBe(true);

    const blocked = await expectAppError(
      () => updateSettings(settingsInput({ currency: 'USD', currencySymbol: '$' })),
      { status: 409, code: 'CURRENCY_CHANGE_REQUIRES_CONFIRMATION' },
    );
    expect(blocked.message).toContain('existing amounts are not converted');

    // Non-currency changes are still allowed.
    const nonCurrency = await updateSettings(settingsInput({ companyName: 'Renamed Co' }));
    expect(nonCurrency.companyName).toBe('Renamed Co');

    // Confirmed change succeeds.
    const confirmed = await updateSettings(
      settingsInput({ currency: 'USD', currencySymbol: '$', confirmCurrencyChange: true }),
    );
    expect(confirmed.currency).toBe('USD');
    expect(confirmed.currencySymbol).toBe('$');

    // Symbol-only change also requires confirmation when records exist.
    await expectAppError(() => updateSettings(settingsInput({ currency: 'USD', currencySymbol: 'US$' })), {
      status: 409,
      code: 'CURRENCY_CHANGE_REQUIRES_CONFIRMATION',
    });
  });

  it('stores and clears the company logo and records logo history', async () => {
    await getSettings();
    const logo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const withLogo = await setCompanyLogo(logo);
    expect(withLogo.companyLogo).toBe(logo);

    const cleared = await setCompanyLogo(null);
    expect(cleared.companyLogo).toBeNull();

    const history = await listChangeHistory({ entityType: 'SETTINGS', page: 1, pageSize: 20 });
    const logoEntries = history.items.filter((h) => h.entityType === 'SETTINGS');
    expect(logoEntries.length).toBeGreaterThanOrEqual(2);
    expect(logoEntries.some((h) => h.newData?.includes('"hasLogo":true'))).toBe(true);
    expect(logoEntries.some((h) => h.newData?.includes('"hasLogo":false'))).toBe(true);
  });
});

async function seedBackupScenario() {
  await getSettings();
  await updateSettings(
    settingsInput({
      companyName: 'Backup Co',
      phone: '021-1234567',
      email: 'backup@example.com',
      address: 'Lahore',
      dateFormat: 'DD-MM-YYYY',
      timezone: 'Asia/Karachi',
      financialYearStartMonth: 7,
      theme: 'LIGHT',
    }),
  );
  const ali = await createParty(
    makeParty({
      name: 'Ali Traders',
      phone: '+92 300 0000001',
      email: 'ali@example.com',
      openingBalance: '1500.25',
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-01-01',
      notes: 'Key customer',
    }),
  );
  const bilal = await createParty(
    makeParty({
      name: 'Bilal Suppliers',
      accountType: 'SUPPLIER',
      openingBalance: '400',
      openingBalanceType: 'CREDIT',
      openingBalanceDate: '2026-01-01',
    }),
  );
  const t1 = (
    await createTransaction(
      makeTransaction(ali.id, {
        transactionDate: '2026-01-05',
        transactionType: 'DEBIT',
        amount: '250.50',
        description: 'Sale 1',
        referenceNumber: 'INV-1',
        paymentMethod: 'CASH',
      }),
    )
  ).transaction;
  const t2 = (
    await createTransaction(
      makeTransaction(ali.id, {
        transactionDate: '2026-01-06',
        transactionType: 'CREDIT',
        amount: '100',
        description: 'Deleted payment',
        paymentMethod: 'BANK_TRANSFER',
      }),
    )
  ).transaction;
  await softDeleteTransaction(t2.id);
  await createTransaction(
    makeTransaction(bilal.id, {
      transactionDate: '2026-01-07',
      transactionType: 'DEBIT',
      amount: '75',
      description: 'Purchase return',
    }),
  );
  const logo =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  await setCompanyLogo(logo);

  return { ali, bilal, t1, t2, logo };
}

describe('JSON backup and restore', () => {
  it('builds a complete, validated backup containing every table', async () => {
    await seedBackupScenario();
    const { backup, filename } = await buildJsonBackup();

    expect(filename).toMatch(/^abyte-ledger-backup-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    expect(backup.format).toBe('abyte-ledger-backup');
    expect(backup.version).toBe(1);
    expect(backup.counts).toEqual({
      parties: 2,
      transactions: 3,
      deletedTransactions: 1,
      changeHistory: expect.any(Number),
      sequences: 2,
    });
    const data = backup.data as {
      settings: { companyName: string; companyLogo: string | null };
      parties: unknown[];
      transactions: unknown[];
      changeHistory: unknown[];
      sequences: Array<{ name: string; currentValue: number }>;
    };
    expect(data.settings.companyName).toBe('Backup Co');
    expect(data.settings.companyLogo).toContain('data:image/png;base64,');
    expect(data.parties).toHaveLength(2);
    expect(data.transactions).toHaveLength(3);
    expect(data.sequences).toEqual([
      { name: 'party', currentValue: 2 },
      { name: 'transaction', currentValue: 3 },
    ]);

    const validation = validateBackupFile(backup);
    expect(validation.ok).toBe(true);
    if (validation.ok) {
      expect(validation.backup.data.parties).toHaveLength(2);
    }
  });

  it('restores a backup atomically, creates a safety backup and preserves future sequences', async () => {
    const seeded = await seedBackupScenario();
    const { backup } = await buildJsonBackup();

    // Mutate the database after the backup was taken.
    const extra = await createParty(makeParty({ name: 'Created After Backup' }));
    await createTransaction(
      makeTransaction(extra.id, { transactionDate: '2026-01-08', amount: '999.99', description: 'Post-backup entry' }),
    );
    await updateSettings(settingsInput({ companyName: 'Changed Later' }));
    await setCompanyLogo(null);

    const summary = await restoreJsonBackup(backup);
    expect(summary).toMatchObject({
      parties: 2,
      transactions: 3,
      deletedTransactions: 1,
      sequences: 2,
      integrityOk: true,
    });
    expect(summary.safetyBackupFile).toMatch(/^abyte-ledger-pre-restore-\d{4}-\d{2}-\d{2}-\d{6}\.json$/);
    expect(summary.changeHistory).toBeGreaterThanOrEqual(1);

    // Safety backup file exists and contains the pre-restore state.
    const safetyPath = `${backupDir()}/${summary.safetyBackupFile}`;
    expect(fs.existsSync(safetyPath)).toBe(true);
    const safetyJson = JSON.parse(fs.readFileSync(safetyPath, 'utf8')) as {
      data: { settings: { companyName: string }; parties: unknown[] };
    };
    expect(safetyJson.data.settings.companyName).toBe('Changed Later');
    expect(safetyJson.data.parties).toHaveLength(3);

    // Database reflects the restored backup.
    const settings = await getSettings();
    expect(settings.companyName).toBe('Backup Co');
    expect(settings.theme).toBe('LIGHT');
    expect(settings.companyLogo).toBe(seeded.logo);
    expect(settings.hasFinancialRecords).toBe(true);

    const ali = await getParty(seeded.ali.id);
    expect(ali?.name).toBe('Ali Traders');
    expect(ali?.balanceMinor).toBe('175075'); // 1500.25 + 250.50 (the deleted 100.00 credit is excluded)
    expect(await getParty(extra.id)).toBeNull();

    const txns = await prisma.transaction.findMany({ orderBy: { transactionNumber: 'asc' } });
    expect(txns).toHaveLength(3);
    expect(txns.filter((t) => t.deletedAt !== null)).toHaveLength(1);
    expect(txns[0].transactionNumber).toBe('TRX-000001');
    expect(txns[0].amountMinor).toBe(25050n);

    // Restore history entry is appended.
    const history = await listChangeHistory({ entityType: 'BACKUP', page: 1, pageSize: 20 });
    expect(history.total).toBe(1);
    expect(history.items[0].action).toBe('IMPORT');
    expect(history.items[0].newData).toContain('"source":"json-backup"');

    // Sequences keep working without collisions.
    const nextParty = await createParty(makeParty({ name: 'Next Party' }));
    expect(nextParty.partyCode).toBe('PTY-000003');
    const nextTxn = await createTransaction(makeTransaction(nextParty.id, { amount: '10' }));
    expect(nextTxn.transaction.transactionNumber).toBe('TRX-000004');
  });

  it('rejects malformed, referentially invalid or sequence-invalid backups without changing data', async () => {
    await seedBackupScenario();
    const before = await buildJsonBackup();
    const beforePartyCount = await prisma.party.count();

    // Structurally invalid
    const invalidError = await expectAppError(() => restoreJsonBackup({}), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(invalidError.fieldErrors?.backup?.length).toBeGreaterThan(0);

    // Missing party reference
    const missingRef = JSON.parse(JSON.stringify(before.backup)) as {
      data: { transactions: Array<{ partyId: string }> };
    };
    missingRef.data.transactions[0].partyId = 'missing-party';
    const refError = await expectAppError(() => restoreJsonBackup(missingRef), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(refError.fieldErrors?.backup?.join(' ')).toContain('missing party');

    // Sequence too low
    const lowSequence = JSON.parse(JSON.stringify(before.backup)) as {
      data: { sequences: Array<{ name: string; currentValue: number }> };
    };
    lowSequence.data.sequences = lowSequence.data.sequences.map((s) =>
      s.name === 'party' ? { ...s, currentValue: 1 } : s,
    );
    const seqError = await expectAppError(() => restoreJsonBackup(lowSequence), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(seqError.fieldErrors?.backup?.join(' ')).toContain('sequence');

    // Wrong format
    const wrongFormat = JSON.parse(JSON.stringify(before.backup)) as { format: string };
    wrongFormat.format = 'other-app';
    await expectAppError(() => restoreJsonBackup(wrongFormat), { status: 400, code: 'VALIDATION_ERROR' });

    // Nothing changed and no safety backups were created for rejected restores.
    expect(await prisma.party.count()).toBe(beforePartyCount);
    const afterFiles = fs.existsSync(backupDir()) ? fs.readdirSync(backupDir()) : [];
    expect(afterFiles.filter((f) => !backupsBefore.has(f))).toEqual([]);
    const settings = await getSettings();
    expect(settings.companyName).toBe('Backup Co');
  });

  it('round-trips an empty database backup', async () => {
    await getSettings();
    const { backup } = await buildJsonBackup();
    const summary = await restoreJsonBackup(backup);
    expect(summary.parties).toBe(0);
    expect(summary.transactions).toBe(0);
    expect(summary.deletedTransactions).toBe(0);
    expect(summary.integrityOk).toBe(true);
    expect(summary.changeHistory).toBe(1);
  });

  it('enforces the maximum backup size', () => {
    expect(() => assertBackupSize('small')).not.toThrow();
    expect(() => assertBackupSize('x'.repeat(26 * 1024 * 1024))).toThrow();
  });
});

describe('database diagnostics and snapshots', () => {
  it('reports pragmas, integrity, counts, sequences and schema version', async () => {
    await seedBackupScenario();
    const info = await getDatabaseInfo();

    expect(info.fileName).toBe('test-integration.db');
    expect(info.integrityOk).toBe(true);
    expect(info.journalMode).toBe('WAL');
    expect(info.foreignKeys).toBe(true);
    expect(info.busyTimeoutMs).toBeGreaterThan(0);
    expect(info.counts).toEqual({
      parties: 2,
      activeParties: 2,
      archivedParties: 0,
      transactions: 3,
      deletedTransactions: 1,
      changeHistory: expect.any(Number),
    });
    expect(info.sequences).toEqual([
      { name: 'party', currentValue: 2 },
      { name: 'transaction', currentValue: 3 },
    ]);
    expect(info.schemaVersion).toBeTruthy();
    expect(info.totalBytes).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(info.serverTime))).toBe(false);
  });

  it('creates a consistent SQLite snapshot using VACUUM INTO', async () => {
    await seedBackupScenario();
    const snapshot = await createDatabaseSnapshot();
    try {
      expect(snapshot.filename).toMatch(/^abyte-ledger-database-\d{4}-\d{2}-\d{2}-\d{6}\.db$/);
      expect(snapshot.contentType).toBe('application/vnd.sqlite3');
      expect(fs.existsSync(snapshot.filePath)).toBe(true);
      const header = Buffer.alloc(16);
      const fd = fs.openSync(snapshot.filePath, 'r');
      fs.readSync(fd, header, 0, 16, 0);
      fs.closeSync(fd);
      expect(header.subarray(0, 15).toString('ascii')).toBe('SQLite format 3');
      expect(fs.statSync(snapshot.filePath).size).toBeGreaterThan(0);
    } finally {
      if (fs.existsSync(snapshot.filePath)) fs.rmSync(snapshot.filePath, { force: true });
    }
  });
});

it('leaves records intact when the safety copy cannot be written', async () => {
  const { backup } = await buildJsonBackup();
  const party = await createParty(makeParty({ name: 'Preserve me' }));
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
    throw new Error('disk full');
  });
  try {
    await expect(restoreJsonBackup(backup)).rejects.toThrow('disk full');
  } finally {
    write.mockRestore();
  }
  expect((await getParty(party.id))?.name).toBe('Preserve me');
});
