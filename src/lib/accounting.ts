/**
 * Centralized accounting engine (pure functions, BigInt minor units).
 *
 * Sign convention (business perspective):
 *   DEBIT  → increases receivable / reduces payable  → positive (+)
 *   CREDIT → increases payable / reduces receivable  → negative (−)
 *
 *   Signed balance = signed opening balance + total debit − total credit
 *   Positive → Receivable (Dr), Negative → Payable (Cr), Zero → Settled
 */

export type BalanceKind = 'RECEIVABLE' | 'PAYABLE' | 'SETTLED';

export type BalanceClassification = {
  kind: BalanceKind;
  /** Short label used in ledgers: "Dr", "Cr" or "" for settled. */
  shortLabel: 'Dr' | 'Cr' | '';
  /** Full label: "Receivable", "Payable" or "Settled". */
  label: 'Receivable' | 'Payable' | 'Settled';
};

export function classifyBalance(balanceMinor: bigint): BalanceClassification {
  if (balanceMinor > 0n) return { kind: 'RECEIVABLE', shortLabel: 'Dr', label: 'Receivable' };
  if (balanceMinor < 0n) return { kind: 'PAYABLE', shortLabel: 'Cr', label: 'Payable' };
  return { kind: 'SETTLED', shortLabel: '', label: 'Settled' };
}

/** Convert an opening balance magnitude + type into a signed balance. */
export function signedOpeningBalance(openingBalanceMinor: bigint, openingBalanceType: string): bigint {
  if (openingBalanceMinor <= 0n) return 0n;
  const magnitude = openingBalanceMinor < 0n ? -openingBalanceMinor : openingBalanceMinor;
  return openingBalanceType === 'CREDIT' ? -magnitude : magnitude;
}

/** Signed effect of a transaction type on the party balance. */
export function signedTransactionChange(transactionType: string, amountMinor: bigint): bigint {
  const magnitude = amountMinor < 0n ? -amountMinor : amountMinor;
  return transactionType === 'CREDIT' ? -magnitude : magnitude;
}

export type PartyOpeningFields = {
  openingBalanceMinor: bigint;
  openingBalanceType: string;
  openingBalanceDate: string | null;
};

/**
 * Balance as of the end of `asOfDate` (inclusive).
 * `debitMinor` / `creditMinor` must already be restricted to valid,
 * non-deleted transactions dated on or before `asOfDate`.
 */
export function balanceAsOf(
  party: PartyOpeningFields,
  debitMinor: bigint,
  creditMinor: bigint,
  asOfDate: string | null,
): bigint {
  const hasOpening = party.openingBalanceMinor > 0n;
  const effectiveDate = party.openingBalanceDate ?? '';
  const openingApplies = hasOpening && (asOfDate === null || effectiveDate <= asOfDate);
  const signedOpening = openingApplies ? signedOpeningBalance(party.openingBalanceMinor, party.openingBalanceType) : 0n;
  return signedOpening + debitMinor - creditMinor;
}

/** Current balance using all valid transactions (no date cut-off). */
export function currentBalance(party: PartyOpeningFields, debitMinor: bigint, creditMinor: bigint): bigint {
  return balanceAsOf(party, debitMinor, creditMinor, null);
}

export type LedgerTransactionInput = {
  id: string;
  transactionNumber: string;
  transactionDate: string;
  transactionType: string;
  amountMinor: bigint;
  description: string;
  narration?: string | null;
  referenceNumber?: string | null;
  paymentMethod?: string | null;
  notes?: string | null;
  createdAt: Date | string;
  deletedAt?: Date | string | null;
};

export type LedgerRow = {
  kind: 'OPENING' | 'TRANSACTION';
  /** Unique key for React lists. */
  key: string;
  transactionId: string | null;
  date: string;
  transactionNumber: string | null;
  description: string;
  narration?: string | null;
  reference: string | null;
  paymentMethod: string | null;
  debitMinor: bigint;
  creditMinor: bigint;
  /** Signed change applied to the running balance. */
  signedChangeMinor: bigint;
  balanceMinor: bigint;
  balanceKind: BalanceKind;
};

export type LedgerInput = {
  openingBalanceMinor: bigint;
  openingBalanceType: string;
  openingBalanceDate: string | null;
  transactions: LedgerTransactionInput[];
  startDate?: string | null;
  endDate?: string | null;
};

export type LedgerResult = {
  /** Party's original opening balance, signed. */
  originalOpeningBalanceMinor: bigint;
  /** Balance carried into the period from before startDate (excludes an opening adjustment shown inside the period). */
  periodOpeningBalanceMinor: bigint;
  /** Signed opening balance adjustment row included in the period (0 when not applicable). */
  openingAdjustmentMinor: bigint;
  /** Opening balance card value: period opening + opening adjustment included in the period. */
  openingBalanceMinor: bigint;
  totalDebitMinor: bigint;
  totalCreditMinor: bigint;
  closingBalanceMinor: bigint;
  closingKind: BalanceClassification;
  /** All rows in the statement (opening adjustment row first on its date), chronologically ordered. */
  rows: LedgerRow[];
  transactionCount: number;
  /** True when the opening balance was effective inside the selected period. */
  openingAdjustmentIncluded: boolean;
};

function timeValue(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

/** Deterministic chronological ordering: date, creation timestamp, unique id. */
export function compareLedgerTransactions(a: LedgerTransactionInput, b: LedgerTransactionInput): number {
  if (a.transactionDate !== b.transactionDate) return a.transactionDate < b.transactionDate ? -1 : 1;
  const ta = timeValue(a.createdAt);
  const tb = timeValue(b.createdAt);
  if (ta !== tb) return ta - tb;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

type RowSortEntry = { date: string; rank: number; createdAt: number; id: string; row: LedgerRow };

/**
 * Build a complete party ledger for a date range.
 *
 * Date range rules:
 *  - Period opening = original opening balance effective before startDate
 *                     + debits before startDate − credits before startDate.
 *  - If the opening balance becomes effective inside [startDate, endDate] it is
 *    shown as a separate opening adjustment row on its effective date and is
 *    included exactly once in running and closing balances.
 *  - If the opening balance date is after endDate it is excluded completely.
 *  - Soft-deleted transactions are ignored.
 *  - When startDate is omitted ("All Dates"), the opening balance appears as a
 *    row on its effective date and there is no carry-forward.
 */
export function buildLedger(input: LedgerInput): LedgerResult {
  const { openingBalanceMinor, openingBalanceType, openingBalanceDate, transactions } = input;
  const startDate = input.startDate ?? null;
  const endDate = input.endDate ?? null;

  const validTransactions = transactions
    .filter((t) => !t.deletedAt)
    .filter((t) => (endDate ? t.transactionDate <= endDate : true));

  const hasOpening = openingBalanceMinor > 0n;
  const signedOpening = hasOpening ? signedOpeningBalance(openingBalanceMinor, openingBalanceType) : 0n;
  const openingEffectiveDate = openingBalanceDate ?? '';

  const beforeStart: LedgerTransactionInput[] = [];
  const inPeriod: LedgerTransactionInput[] = [];
  for (const t of validTransactions) {
    if (startDate && t.transactionDate < startDate) beforeStart.push(t);
    else inPeriod.push(t);
  }

  let beforeDebit = 0n;
  let beforeCredit = 0n;
  for (const t of beforeStart) {
    if (t.transactionType === 'DEBIT') beforeDebit += t.amountMinor;
    else beforeCredit += t.amountMinor;
  }

  const openingBeforeStart = hasOpening && startDate !== null && openingEffectiveDate < startDate;
  const openingRowIncluded =
    hasOpening &&
    (startDate === null || openingEffectiveDate >= startDate) &&
    (endDate === null || openingEffectiveDate <= endDate);

  const periodOpeningBalanceMinor = (openingBeforeStart ? signedOpening : 0n) + beforeDebit - beforeCredit;
  const openingAdjustmentMinor = openingRowIncluded ? signedOpening : 0n;

  inPeriod.sort(compareLedgerTransactions);

  let totalDebit = 0n;
  let totalCredit = 0n;
  const entries: RowSortEntry[] = [];

  if (openingRowIncluded) {
    entries.push({
      date: openingEffectiveDate,
      rank: 0,
      createdAt: Number.NEGATIVE_INFINITY,
      id: '',
      row: {
        kind: 'OPENING',
        key: 'opening-balance',
        transactionId: null,
        date: openingEffectiveDate,
        transactionNumber: null,
        description: 'Opening Balance',
        reference: null,
        paymentMethod: null,
        debitMinor: 0n,
        creditMinor: 0n,
        signedChangeMinor: signedOpening,
        balanceMinor: 0n,
        balanceKind: 'SETTLED',
      },
    });
  }

  for (const t of inPeriod) {
    const debit = t.transactionType === 'DEBIT' ? t.amountMinor : 0n;
    const credit = t.transactionType === 'CREDIT' ? t.amountMinor : 0n;
    totalDebit += debit;
    totalCredit += credit;
    entries.push({
      date: t.transactionDate,
      rank: 1,
      createdAt: timeValue(t.createdAt),
      id: t.id,
      row: {
        kind: 'TRANSACTION',
        key: t.id,
        transactionId: t.id,
        date: t.transactionDate,
        transactionNumber: t.transactionNumber,
        description: t.description,
        narration: t.narration,
        reference: t.referenceNumber ?? null,
        paymentMethod: t.paymentMethod ?? null,
        debitMinor: debit,
        creditMinor: credit,
        signedChangeMinor: signedTransactionChange(t.transactionType, t.amountMinor),
        balanceMinor: 0n,
        balanceKind: 'SETTLED',
      },
    });
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });

  let running = periodOpeningBalanceMinor;
  const rows: LedgerRow[] = [];
  for (const entry of entries) {
    running += entry.row.signedChangeMinor;
    const row = { ...entry.row, balanceMinor: running, balanceKind: classifyBalance(running).kind };
    rows.push(row);
  }

  const closingBalanceMinor = periodOpeningBalanceMinor + openingAdjustmentMinor + totalDebit - totalCredit;

  return {
    originalOpeningBalanceMinor: signedOpening,
    periodOpeningBalanceMinor,
    openingAdjustmentMinor,
    openingBalanceMinor: periodOpeningBalanceMinor + openingAdjustmentMinor,
    totalDebitMinor: totalDebit,
    totalCreditMinor: totalCredit,
    closingBalanceMinor,
    closingKind: classifyBalance(closingBalanceMinor),
    rows,
    transactionCount: inPeriod.length,
    openingAdjustmentIncluded: openingRowIncluded,
  };
}

/**
 * Dashboard aggregates from independent party balances.
 * Receivables = Σ positive balances; Payables = Σ |negative balances|; Net = Receivables − Payables.
 */
export function aggregateOutstanding(balances: bigint[]): {
  receivablesMinor: bigint;
  payablesMinor: bigint;
  netOutstandingMinor: bigint;
} {
  let receivables = 0n;
  let payables = 0n;
  for (const balance of balances) {
    if (balance > 0n) receivables += balance;
    else if (balance < 0n) payables += -balance;
  }
  return {
    receivablesMinor: receivables,
    payablesMinor: payables,
    netOutstandingMinor: receivables - payables,
  };
}
