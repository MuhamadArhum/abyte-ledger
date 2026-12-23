import { describe, expect, it } from 'vitest';
import { validateBackupFile } from '@/validations/backup';
import { partyFormSchema, partyFormToRecord, partyListQuerySchema } from '@/validations/party';
import { reportParamsSchema, reportTypeSchema, REPORT_TYPES } from '@/validations/report';
import { settingsUpdateSchema } from '@/validations/settings';
import {
  transactionFormSchema,
  transactionListQuerySchema,
  transactionUpdateSchema,
  transactionFormToRecord,
} from '@/validations/transaction';
import { zodFieldErrors } from '@/validations/common';

function validPartyInput(overrides: Record<string, unknown> = {}) {
  return {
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
  };
}

function validTransactionInput(overrides: Record<string, unknown> = {}) {
  return {
    transactionDate: '2026-01-15',
    partyId: 'party-1',
    transactionType: 'DEBIT',
    amount: '1,000.50',
    description: 'Sale invoice',
    referenceNumber: '',
    paymentMethod: '',
    notes: '',
    idempotencyKey: 'idem-key-0001',
    ...overrides,
  };
}

function validSettingsInput(overrides: Record<string, unknown> = {}) {
  return {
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
  };
}

const TIMESTAMP = '2026-12-17T10:00:00.000Z';

function validBackupFixture() {
  return {
    format: 'abyte-ledger-backup',
    version: 1,
    createdAt: TIMESTAMP,
    createdBy: 'Abyte Ledger',
    data: {
      settings: {
        id: 'singleton',
        companyName: 'Abyte Ledger',
        companyLogo: null,
        phone: null,
        email: null as string | null,
        address: null,
        currency: 'PKR',
        currencySymbol: 'Rs.',
        dateFormat: 'DD-MM-YYYY',
        timezone: 'Asia/Karachi',
        financialYearStartMonth: 7,
        theme: 'SYSTEM',
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP,
      },
      parties: [
        {
          id: 'party-1',
          partyCode: 'PTY-000001',
          name: 'Ali Traders',
          accountType: 'CUSTOMER',
          phone: null,
          email: null as string | null,
          address: null,
          openingBalanceMinor: '0',
          openingBalanceType: 'DEBIT',
          openingBalanceDate: null as string | null,
          notes: null,
          status: 'ACTIVE',
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
        },
      ],
      transactions: [
        {
          id: 'txn-1',
          transactionNumber: 'TRX-000001',
          partyId: 'party-1',
          transactionDate: '2026-01-15',
          transactionType: 'DEBIT',
          amountMinor: '100050',
          description: 'Sale invoice',
          referenceNumber: null,
          paymentMethod: 'CASH',
          notes: null,
          idempotencyKey: 'idem-key-0001',
          createdAt: TIMESTAMP,
          updatedAt: TIMESTAMP,
          deletedAt: null,
        },
      ],
      changeHistory: [
        {
          id: 'hist-1',
          entityType: 'PARTY',
          entityId: 'party-1',
          action: 'CREATE',
          previousData: null,
          newData: '{"name":"Ali Traders"}',
          createdAt: TIMESTAMP,
        },
      ],
      sequences: [
        { name: 'party', currentValue: 1 },
        { name: 'transaction', currentValue: 1 },
      ],
    },
  };
}

describe('party validation', () => {
  it('accepts a minimal party and normalises optional empty strings', () => {
    const parsed = partyFormSchema.parse(validPartyInput());
    expect(parsed.name).toBe('Ali Traders');
    expect(parsed.accountType).toBe('CUSTOMER');
    expect(parsed.status).toBe('ACTIVE');

    const record = partyFormToRecord(parsed);
    expect(record.openingBalanceMinor).toBe(0n);
    expect(record.openingBalanceDate).toBeNull();
    expect(record.phone).toBeNull();
    expect(record.email).toBeNull();
    expect(record.address).toBeNull();
    expect(record.notes).toBeNull();
  });

  it('requires an opening balance date for a non-zero opening balance', () => {
    const missingDate = partyFormSchema.safeParse(validPartyInput({ openingBalance: '500', openingBalanceDate: '' }));
    expect(missingDate.success).toBe(false);
    if (!missingDate.success) {
      expect(zodFieldErrors(missingDate.error).openingBalanceDate?.[0]).toBe(
        'Opening balance date is required for a non-zero opening balance.',
      );
    }

    const valid = partyFormSchema.parse(
      validPartyInput({ openingBalance: '1,250.75', openingBalanceDate: '2026-01-01', openingBalanceType: 'CREDIT' }),
    );
    const record = partyFormToRecord(valid);
    expect(record.openingBalanceMinor).toBe(125075n);
    expect(record.openingBalanceType).toBe('CREDIT');
    expect(record.openingBalanceDate).toBe('2026-01-01');
  });

  it('rejects invalid opening balances, dates, email and account type', () => {
    for (const bad of ['-10', '1.234', 'abc', '99999999999999']) {
      const parsed = partyFormSchema.safeParse(
        validPartyInput({ openingBalance: bad, openingBalanceDate: '2026-01-01' }),
      );
      expect(parsed.success, `opening balance ${bad}`).toBe(false);
      if (!parsed.success) expect(zodFieldErrors(parsed.error).openingBalance).toBeDefined();
    }

    expect(
      partyFormSchema.safeParse(validPartyInput({ openingBalance: '10', openingBalanceDate: '2026-02-30' })).success,
    ).toBe(false);
    // Zero opening balance with an invalid date is still rejected.
    expect(
      partyFormSchema.safeParse(validPartyInput({ openingBalance: '0', openingBalanceDate: 'nope' })).success,
    ).toBe(false);
    // Zero opening balance with no date is valid.
    expect(partyFormSchema.safeParse(validPartyInput({ openingBalance: '0', openingBalanceDate: '' })).success).toBe(
      true,
    );
    // Zero opening balance with a valid date is allowed but the date is dropped when stored.
    const zeroWithDate = partyFormSchema.parse(
      validPartyInput({ openingBalance: '0', openingBalanceDate: '2026-01-01' }),
    );
    expect(partyFormToRecord(zeroWithDate).openingBalanceDate).toBeNull();

    expect(partyFormSchema.safeParse(validPartyInput({ email: 'not-an-email' })).success).toBe(false);
    expect(partyFormSchema.safeParse(validPartyInput({ email: 'ali@example.com' })).success).toBe(true);
    expect(partyFormSchema.safeParse(validPartyInput({ accountType: 'INVALID' })).success).toBe(false);
    expect(partyFormSchema.safeParse(validPartyInput({ status: 'DELETED' })).success).toBe(false);
    expect(partyFormSchema.safeParse(validPartyInput({ name: '' })).success).toBe(false);
    expect(partyFormSchema.safeParse(validPartyInput({ phone: 'abc' })).success).toBe(false);
  });

  it('applies safe defaults to party list queries', () => {
    expect(partyListQuerySchema.parse({})).toMatchObject({
      q: '',
      accountType: 'ALL',
      status: 'ALL',
      balance: 'ALL',
      sortBy: 'partyCode',
      sortDir: 'asc',
      page: 1,
      pageSize: 10,
    });
    expect(partyListQuerySchema.parse({ page: '0', pageSize: '999', sortDir: 'sideways' })).toMatchObject({
      page: 1,
      pageSize: 10,
      sortDir: 'asc',
    });
    expect(partyListQuerySchema.parse({ page: '3', pageSize: '20', sortBy: 'name', sortDir: 'desc' })).toMatchObject({
      page: 3,
      pageSize: 20,
      sortBy: 'name',
      sortDir: 'desc',
    });
  });
});

describe('transaction validation', () => {
  it('validates and converts a debit/credit transaction', () => {
    const parsed = transactionFormSchema.parse(validTransactionInput());
    expect(transactionFormToRecord(parsed)).toMatchObject({
      transactionDate: '2026-01-15',
      partyId: 'party-1',
      transactionType: 'DEBIT',
      amountMinor: 100050n,
      description: 'Sale invoice',
      referenceNumber: null,
      paymentMethod: null,
      notes: null,
      idempotencyKey: 'idem-key-0001',
    });

    const credit = transactionFormSchema.parse(
      validTransactionInput({ transactionType: 'CREDIT', amount: '200.00', paymentMethod: 'BANK_TRANSFER' }),
    );
    expect(transactionFormToRecord(credit)).toMatchObject({ amountMinor: 20000n, paymentMethod: 'BANK_TRANSFER' });
  });

  it('rejects invalid amounts, dates, idempotency keys and descriptions', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ amount: '0' }, 'amount'],
      [{ amount: '-5' }, 'amount'],
      [{ amount: '1.234' }, 'amount'],
      [{ amount: 'abc' }, 'amount'],
      [{ transactionDate: '2026-02-30' }, 'transactionDate'],
      [{ transactionDate: '' }, 'transactionDate'],
      [{ transactionType: 'ADJUSTMENT' }, 'transactionType'],
      [{ partyId: '' }, 'partyId'],
      [{ description: '' }, 'description'],
      [{ idempotencyKey: 'short' }, 'idempotencyKey'],
      [{ idempotencyKey: 'has spaces in it' }, 'idempotencyKey'],
      [{ paymentMethod: 'CRYPTO' }, 'paymentMethod'],
    ];
    for (const [overrides, field] of cases) {
      const parsed = transactionFormSchema.safeParse(validTransactionInput(overrides));
      expect(parsed.success, `field ${field}`).toBe(false);
      if (!parsed.success) expect(zodFieldErrors(parsed.error)[field], `field ${field}`).toBeDefined();
    }
  });

  it('validates update payloads without requiring an idempotency key', () => {
    const { idempotencyKey: _ignored, ...withoutKey } = validTransactionInput();
    const parsed = transactionUpdateSchema.parse(withoutKey);
    expect(parsed.amount).toBe('1,000.50');
    expect(transactionUpdateSchema.safeParse({ ...withoutKey, amount: '0' }).success).toBe(false);
  });

  it('applies transaction list defaults and rejects inverted ranges', () => {
    expect(transactionListQuerySchema.parse({})).toMatchObject({
      q: '',
      partyId: 'ALL',
      type: 'ALL',
      paymentMethod: 'ALL',
      view: 'active',
      sortBy: 'transactionDate',
      sortDir: 'desc',
      page: 1,
      pageSize: 10,
    });

    const badDates = transactionListQuerySchema.safeParse({ startDate: '2026-02-01', endDate: '2026-01-01' });
    expect(badDates.success).toBe(false);
    if (!badDates.success)
      expect(zodFieldErrors(badDates.error).endDate?.[0]).toBe('End date cannot be before start date.');

    const badAmounts = transactionListQuerySchema.safeParse({ minAmount: '500', maxAmount: '100' });
    expect(badAmounts.success).toBe(false);
    if (!badAmounts.success) {
      expect(zodFieldErrors(badAmounts.error).maxAmount?.[0]).toBe(
        'Maximum amount cannot be less than minimum amount.',
      );
    }
    expect(transactionListQuerySchema.safeParse({ minAmount: 'abc' }).success).toBe(false);
    expect(transactionListQuerySchema.parse({ pageSize: '25' }).pageSize).toBe(10);
    expect(transactionListQuerySchema.parse({ pageSize: '50', view: 'deleted' })).toMatchObject({
      pageSize: 50,
      view: 'deleted',
    });
  });
});

describe('report validation', () => {
  it('recognises all 13 report types and rejects unknown ones', () => {
    expect(REPORT_TYPES).toHaveLength(13);
    for (const type of REPORT_TYPES) {
      expect(reportTypeSchema.safeParse(type).success).toBe(true);
    }
    expect(reportTypeSchema.safeParse('unknown').success).toBe(false);
  });

  it('normalises report params with safe defaults', () => {
    const parsed = reportParamsSchema.parse({ startDate: '', endDate: '', partyId: 'ALL', page: '2', pageSize: '50' });
    expect(parsed.startDate).toBeUndefined();
    expect(parsed.endDate).toBeUndefined();
    expect(parsed.partyId).toBeUndefined();
    expect(parsed.accountType).toBe('ALL');
    expect(parsed.transactionType).toBe('ALL');
    expect(parsed.paymentMethod).toBe('ALL');
    expect(parsed.balanceType).toBe('ALL');
    expect(parsed.partyStatus).toBe('ALL');
    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(50);
  });

  it('rejects invalid dates, inverted date ranges and invalid party ids', () => {
    expect(reportParamsSchema.safeParse({ startDate: '2026-02-30' }).success).toBe(false);
    expect(reportParamsSchema.safeParse({ partyId: '' }).success).toBe(true);
    const inverted = reportParamsSchema.safeParse({ startDate: '2026-02-01', endDate: '2026-01-01' });
    expect(inverted.success).toBe(false);
    if (!inverted.success)
      expect(zodFieldErrors(inverted.error).endDate?.[0]).toBe('End date cannot be before start date.');
  });
});

describe('settings validation', () => {
  it('normalises currencies and accepts valid settings', () => {
    const parsed = settingsUpdateSchema.parse(validSettingsInput({ currency: 'usd', currencySymbol: ' $ ' }));
    expect(parsed.currency).toBe('USD');
    expect(parsed.currencySymbol).toBe('$');
    expect(parsed.financialYearStartMonth).toBe(7);
    expect(parsed.confirmCurrencyChange).toBeUndefined();
  });

  it('rejects invalid settings', () => {
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ companyName: '' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ currency: 'US' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ currencySymbol: '' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ currencySymbol: '1234567' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ dateFormat: 'YYYY/MM/DD' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ timezone: 'Invalid/Zone' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ financialYearStartMonth: 0 })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ financialYearStartMonth: 13 })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ financialYearStartMonth: 7.5 })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ theme: 'BLUE' })).success).toBe(false);
    expect(settingsUpdateSchema.safeParse(validSettingsInput({ email: 'bad' })).success).toBe(false);
  });
});

describe('backup validation', () => {
  it('accepts a valid backup fixture', () => {
    const result = validateBackupFile(validBackupFixture());
    expect(result.ok).toBe(true);
  });

  it('rejects non-backup structures and wrong format/version', () => {
    expect(validateBackupFile(null).ok).toBe(false);
    expect(validateBackupFile({}).ok).toBe(false);

    const wrongFormat = validBackupFixture();
    wrongFormat.format = 'something-else';
    expect(validateBackupFile(wrongFormat).ok).toBe(false);

    const wrongVersion = validBackupFixture();
    wrongVersion.version = 2;
    const versionResult = validateBackupFile(wrongVersion);
    expect(versionResult.ok).toBe(false);
    if (!versionResult.ok)
      expect(versionResult.errors.some((e) => e.includes('Unsupported backup schema version'))).toBe(true);
  });

  it('rejects invalid monetary values and party fields', () => {
    const negativeTxn = validBackupFixture();
    negativeTxn.data.transactions[0].amountMinor = '-100';
    expect(validateBackupFile(negativeTxn).ok).toBe(false);

    const zeroTxn = validBackupFixture();
    zeroTxn.data.transactions[0].amountMinor = '0';
    expect(validateBackupFile(zeroTxn).ok).toBe(false);

    const badPartyCode = validBackupFixture();
    badPartyCode.data.parties[0].partyCode = 'PTY-XYZ';
    expect(validateBackupFile(badPartyCode).ok).toBe(false);

    const missingOpeningDate = validBackupFixture();
    missingOpeningDate.data.parties[0].openingBalanceMinor = '5000';
    missingOpeningDate.data.parties[0].openingBalanceDate = null;
    expect(validateBackupFile(missingOpeningDate).ok).toBe(false);

    const badEmail = validBackupFixture();
    badEmail.data.parties[0].email = 'nope';
    expect(validateBackupFile(badEmail).ok).toBe(false);
  });

  it('rejects duplicate ids, missing party references and sequence violations', () => {
    const duplicateCode = validBackupFixture();
    duplicateCode.data.parties.push({ ...duplicateCode.data.parties[0], id: 'party-2' });
    const dupCodeResult = validateBackupFile(duplicateCode);
    expect(dupCodeResult.ok).toBe(false);
    if (!dupCodeResult.ok) expect(dupCodeResult.errors.some((e) => e.includes('Duplicate party code'))).toBe(true);

    const duplicateId = validBackupFixture();
    duplicateId.data.parties.push({ ...duplicateId.data.parties[0], partyCode: 'PTY-000002' });
    const dupIdResult = validateBackupFile(duplicateId);
    expect(dupIdResult.ok).toBe(false);
    if (!dupIdResult.ok) expect(dupIdResult.errors.some((e) => e.includes('Duplicate party id'))).toBe(true);

    const missingParty = validBackupFixture();
    missingParty.data.transactions[0].partyId = 'missing';
    const missingResult = validateBackupFile(missingParty);
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) {
      expect(missingResult.errors.some((e) => e.includes('references a missing party'))).toBe(true);
    }

    const duplicateIdem = validBackupFixture();
    duplicateIdem.data.transactions.push({
      ...duplicateIdem.data.transactions[0],
      id: 'txn-2',
      transactionNumber: 'TRX-000002',
    });
    const dupIdemResult = validateBackupFile(duplicateIdem);
    expect(dupIdemResult.ok).toBe(false);
    if (!dupIdemResult.ok) expect(dupIdemResult.errors.some((e) => e.includes('Duplicate idempotency key'))).toBe(true);

    const lowSequence = validBackupFixture();
    lowSequence.data.sequences[0].currentValue = 0;
    const lowSeqResult = validateBackupFile(lowSequence);
    expect(lowSeqResult.ok).toBe(false);
    if (!lowSeqResult.ok) {
      expect(
        lowSeqResult.errors.some((e) =>
          e.includes('Party sequence value (0) is lower than the highest party code (1)'),
        ),
      ).toBe(true);
    }

    const missingSequence = validBackupFixture();
    missingSequence.data.sequences = [{ name: 'party', currentValue: 1 }];
    const missingSeqResult = validateBackupFile(missingSequence);
    expect(missingSeqResult.ok).toBe(false);
    if (!missingSeqResult.ok)
      expect(missingSeqResult.errors.some((e) => e.includes('missing the transaction sequence'))).toBe(true);
  });

  it('rejects transactions dated before the party opening balance date and malformed history JSON', () => {
    const beforeOpening = validBackupFixture();
    beforeOpening.data.parties[0].openingBalanceMinor = '5000';
    beforeOpening.data.parties[0].openingBalanceDate = '2026-02-01';
    const beforeResult = validateBackupFile(beforeOpening);
    expect(beforeResult.ok).toBe(false);
    if (!beforeResult.ok) {
      expect(beforeResult.errors.some((e) => e.includes('dated before party PTY-000001'))).toBe(true);
    }

    const deletedBeforeOpening = {
      ...beforeOpening,
      data: {
        ...beforeOpening.data,
        transactions: beforeOpening.data.transactions.map((tx) => ({ ...tx, deletedAt: '2026-03-01T00:00:00.000Z' })),
      },
    };
    expect(validateBackupFile(deletedBeforeOpening).ok).toBe(true);

    const badHistory = validBackupFixture();
    badHistory.data.changeHistory[0].newData = '{not json';
    const historyResult = validateBackupFile(badHistory);
    expect(historyResult.ok).toBe(false);
    if (!historyResult.ok) expect(historyResult.errors.some((e) => e.includes('invalid JSON'))).toBe(true);

    const duplicateHistory = validBackupFixture();
    duplicateHistory.data.changeHistory.push({ ...duplicateHistory.data.changeHistory[0] });
    expect(validateBackupFile(duplicateHistory).ok).toBe(false);
  });
});
