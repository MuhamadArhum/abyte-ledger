import { validLogo } from './logo';
import { z } from 'zod';
import {
  ACCOUNT_TYPE_VALUES,
  DATE_FORMAT_VALUES,
  ENTITY_TYPES,
  HISTORY_ACTIONS,
  PARTY_STATUS_VALUES,
  PAYMENT_METHOD_VALUES,
  THEME_VALUES,
} from '@/constants';
import { isValidDateString, isValidTimeZone } from '@/lib/dates';
import { MAX_AMOUNT_MINOR } from '@/lib/money';

export const BACKUP_FORMAT = 'abyte-ledger-backup';
export const BACKUP_VERSION = 1;

const isoDateTime = z
  .string()
  .min(1)
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid timestamp.' });

const minorString = z.string().regex(/^-?\d{1,18}$/, 'Invalid monetary amount.');

const nonNegativeMinor = minorString.refine((v) => {
  const n = BigInt(v);
  return n >= 0n && n <= MAX_AMOUNT_MINOR;
}, 'Opening balance amount is out of range.');

const positiveMinor = minorString.refine((v) => {
  const n = BigInt(v);
  return n > 0n && n <= MAX_AMOUNT_MINOR;
}, 'Transaction amount must be greater than zero and within limits.');

const nullableText = (max: number) => z.string().max(max, 'Text value is too long.').nullable();

const backupPartySchema = z
  .object({
    id: z.string().min(1, 'Party id is required.').max(64),
    partyCode: z.string().regex(/^PTY-\d{6,9}$/, 'Invalid party code format.'),
    name: z.string().min(1, 'Party name is required.').max(120),
    accountType: z.enum(ACCOUNT_TYPE_VALUES, { message: 'Invalid account type.' }),
    phone: nullableText(30),
    email: nullableText(200),
    address: nullableText(300),
    openingBalanceMinor: nonNegativeMinor,
    openingBalanceType: z.enum(['DEBIT', 'CREDIT'], { message: 'Invalid opening balance type.' }),
    openingBalanceDate: z
      .string()
      .refine((v) => isValidDateString(v), { message: 'Invalid opening balance date.' })
      .nullable(),
    notes: nullableText(1000),
    status: z.enum(PARTY_STATUS_VALUES, { message: 'Invalid party status.' }),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
  })
  .superRefine((party, ctx) => {
    if (BigInt(party.openingBalanceMinor) > 0n && !party.openingBalanceDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['openingBalanceDate'],
        message: 'A non-zero opening balance requires a date.',
      });
    }
    if (party.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(party.email)) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Invalid email address.' });
    }
  });

const backupTransactionSchema = z.object({
  id: z.string().min(1, 'Transaction id is required.').max(64),
  transactionNumber: z.string().regex(/^TRX-\d{6,9}$/, 'Invalid transaction number format.'),
  partyId: z.string().min(1, 'Transaction party reference is required.').max(64),
  transactionDate: z.string().refine((v) => isValidDateString(v), { message: 'Invalid transaction date.' }),
  transactionType: z.enum(['DEBIT', 'CREDIT'], { message: 'Invalid transaction type.' }),
  amountMinor: positiveMinor,
  narration: nullableText(500).optional(),
  description: z.string().min(1, 'Transaction description is required.').max(500),
  referenceNumber: nullableText(100),
  paymentMethod: z.enum(PAYMENT_METHOD_VALUES, { message: 'Invalid payment method.' }).nullable(),
  notes: nullableText(1000),
  idempotencyKey: z.string().min(8, 'Invalid idempotency key.').max(100),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  deletedAt: isoDateTime.nullable(),
});

const backupSettingsSchema = z.object({
  id: z.literal('singleton').optional(),
  companyName: z.string().min(1, 'Company name is required.').max(120),
  companyLogo: z
    .string()
    .max(700_000, 'Company logo is too large.')
    .refine(validLogo, 'Invalid company logo.')
    .nullable(),
  phone: nullableText(30),
  email: nullableText(200),
  address: nullableText(300),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Invalid currency code.'),
  currencySymbol: z.string().min(1).max(6),
  dateFormat: z.enum(DATE_FORMAT_VALUES, { message: 'Invalid date format.' }),
  timezone: z.string().refine((tz) => isValidTimeZone(tz), { message: 'Invalid time zone.' }),
  financialYearStartMonth: z.number().int().min(1).max(12),
  theme: z.enum(THEME_VALUES, { message: 'Invalid theme.' }),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const backupHistorySchema = z.object({
  id: z.string().min(1).max(64),
  entityType: z.enum([ENTITY_TYPES.PARTY, ENTITY_TYPES.TRANSACTION, ENTITY_TYPES.SETTINGS, ENTITY_TYPES.BACKUP]),
  entityId: z.string().min(1).max(64),
  action: z.enum([
    HISTORY_ACTIONS.CREATE,
    HISTORY_ACTIONS.UPDATE,
    HISTORY_ACTIONS.DELETE,
    HISTORY_ACTIONS.RESTORE,
    HISTORY_ACTIONS.ARCHIVE,
    HISTORY_ACTIONS.UNARCHIVE,
    HISTORY_ACTIONS.IMPORT,
    HISTORY_ACTIONS.SETTINGS_UPDATE,
  ]),
  previousData: z.string().max(300_000).nullable(),
  newData: z.string().max(300_000).nullable(),
  createdAt: isoDateTime,
});

const backupSequenceSchema = z.object({
  name: z.enum(['party', 'transaction']),
  currentValue: z.number().int().min(0).max(1_000_000_000),
});

export const backupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT, { message: 'Unrecognised backup file format.' }),
  version: z.number().int(),
  createdAt: isoDateTime,
  createdBy: z.string().max(120).optional(),
  data: z.object({
    settings: backupSettingsSchema,
    parties: z.array(backupPartySchema).max(100_000),
    transactions: z.array(backupTransactionSchema).max(1_000_000),
    changeHistory: z.array(backupHistorySchema).max(1_000_000),
    sequences: z.array(backupSequenceSchema).max(10),
  }),
});

export type BackupFile = z.output<typeof backupFileSchema>;
export type BackupParty = z.output<typeof backupPartySchema>;
export type BackupTransaction = z.output<typeof backupTransactionSchema>;
export type BackupSettings = z.output<typeof backupSettingsSchema>;
export type BackupHistory = z.output<typeof backupHistorySchema>;
export type BackupSequence = z.output<typeof backupSequenceSchema>;

export type BackupValidationResult = { ok: true; backup: BackupFile } | { ok: false; errors: string[] };

/** Validate a parsed JSON value as a complete Abyte Ledger backup (structure + referential integrity). */
export function validateBackupFile(input: unknown): BackupValidationResult {
  const parsed = backupFileSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.issues.slice(0, 20).map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : 'backup';
      return `${path}: ${issue.message}`;
    });
    return { ok: false, errors };
  }
  const backup = parsed.data;
  const errors: string[] = [];

  if (backup.version !== BACKUP_VERSION) {
    errors.push(`Unsupported backup schema version: ${backup.version}. Expected version ${BACKUP_VERSION}.`);
  }

  const { parties, transactions, changeHistory, sequences } = backup.data;

  // Unique identifiers
  const partyIds = new Set<string>();
  const partyCodes = new Set<string>();
  let maxPartyNumber = 0;
  for (const party of parties) {
    if (partyIds.has(party.id)) errors.push(`Duplicate party id: ${party.id}`);
    partyIds.add(party.id);
    if (partyCodes.has(party.partyCode)) errors.push(`Duplicate party code: ${party.partyCode}`);
    partyCodes.add(party.partyCode);
    const num = Number(party.partyCode.slice(4));
    if (Number.isFinite(num) && num > maxPartyNumber) maxPartyNumber = num;
  }

  const txnIds = new Set<string>();
  const txnNumbers = new Set<string>();
  const idemKeys = new Set<string>();
  let maxTxnNumber = 0;
  for (const txn of transactions) {
    if (txnIds.has(txn.id)) errors.push(`Duplicate transaction id: ${txn.id}`);
    txnIds.add(txn.id);
    if (txnNumbers.has(txn.transactionNumber)) errors.push(`Duplicate transaction number: ${txn.transactionNumber}`);
    txnNumbers.add(txn.transactionNumber);
    if (idemKeys.has(txn.idempotencyKey))
      errors.push(`Duplicate idempotency key on transaction: ${txn.transactionNumber}`);
    idemKeys.add(txn.idempotencyKey);
    if (!partyIds.has(txn.partyId)) {
      errors.push(`Transaction ${txn.transactionNumber} references a missing party (${txn.partyId}).`);
    }
    const num = Number(txn.transactionNumber.slice(4));
    if (Number.isFinite(num) && num > maxTxnNumber) maxTxnNumber = num;
  }

  // Opening balance date must not be after earliest transaction date for a party.
  const partyById = new Map(parties.map((p) => [p.id, p]));
  for (const txn of transactions) {
    const party = partyById.get(txn.partyId);
    if (
      !txn.deletedAt &&
      party &&
      BigInt(party.openingBalanceMinor) > 0n &&
      party.openingBalanceDate &&
      txn.transactionDate < party.openingBalanceDate
    ) {
      errors.push(
        `Transaction ${txn.transactionNumber} is dated before party ${party.partyCode}'s opening balance date.`,
      );
    }
  }

  // History references (only entity types we validate)
  const historyIds = new Set<string>();
  for (const h of changeHistory) {
    if (historyIds.has(h.id)) errors.push(`Duplicate change history id: ${h.id}`);
    historyIds.add(h.id);
    if (h.entityType === ENTITY_TYPES.PARTY && !partyIds.has(h.entityId) && h.entityId !== '__missing__') {
      // Historical entries for deleted parties are permitted (the party no longer exists), but flag malformed ids only.
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(h.entityId)) errors.push(`Invalid change history entity id: ${h.entityId}`);
    }
    for (const [label, payload] of [
      ['previousData', h.previousData],
      ['newData', h.newData],
    ] as const) {
      if (payload !== null) {
        try {
          JSON.parse(payload);
        } catch {
          errors.push(`Change history ${h.id} has invalid JSON in ${label}.`);
        }
      }
    }
  }

  // Sequences must not be lower than existing identifiers (otherwise new codes would collide)
  const seqMap = new Map<string, number>();
  for (const seq of sequences) {
    if (seqMap.has(seq.name)) errors.push(`Duplicate sequence entry: ${seq.name}`);
    seqMap.set(seq.name, seq.currentValue);
  }
  const partySeq = seqMap.get('party');
  const txnSeq = seqMap.get('transaction');
  if (partySeq === undefined && maxPartyNumber > 0) {
    errors.push('Backup is missing the party sequence.');
  } else if (partySeq !== undefined && partySeq < maxPartyNumber) {
    errors.push(`Party sequence value (${partySeq}) is lower than the highest party code (${maxPartyNumber}).`);
  }
  if (txnSeq === undefined && maxTxnNumber > 0) {
    errors.push('Backup is missing the transaction sequence.');
  } else if (txnSeq !== undefined && txnSeq < maxTxnNumber) {
    errors.push(
      `Transaction sequence value (${txnSeq}) is lower than the highest transaction number (${maxTxnNumber}).`,
    );
  }

  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 25) };
  return { ok: true, backup };
}
