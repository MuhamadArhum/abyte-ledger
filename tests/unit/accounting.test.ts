import { describe, expect, it } from 'vitest';
import {
  aggregateOutstanding,
  balanceAsOf,
  buildLedger,
  classifyBalance,
  compareLedgerTransactions,
  currentBalance,
  signedOpeningBalance,
  signedTransactionChange,
  type LedgerTransactionInput,
} from '@/lib/accounting';

function txn(overrides: Partial<LedgerTransactionInput> & { id: string }): LedgerTransactionInput {
  return {
    transactionNumber: `TRX-${overrides.id}`,
    transactionDate: '2026-01-01',
    transactionType: 'DEBIT',
    amountMinor: 1000n,
    description: 'Transaction',
    referenceNumber: null,
    paymentMethod: null,
    notes: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('balance classification and signs', () => {
  it('classifies positive as receivable, negative as payable and zero as settled', () => {
    expect(classifyBalance(1n)).toEqual({ kind: 'RECEIVABLE', shortLabel: 'Dr', label: 'Receivable' });
    expect(classifyBalance(-1n)).toEqual({ kind: 'PAYABLE', shortLabel: 'Cr', label: 'Payable' });
    expect(classifyBalance(0n)).toEqual({ kind: 'SETTLED', shortLabel: '', label: 'Settled' });
  });

  it('derives signed opening balances from magnitude and type', () => {
    expect(signedOpeningBalance(10000n, 'DEBIT')).toBe(10000n);
    expect(signedOpeningBalance(10000n, 'CREDIT')).toBe(-10000n);
    expect(signedOpeningBalance(0n, 'CREDIT')).toBe(0n);
    // Stored opening balances are non-negative magnitudes; non-positive input means no opening balance.
    expect(signedOpeningBalance(-5000n, 'CREDIT')).toBe(0n);
    expect(signedOpeningBalance(-5000n, 'DEBIT')).toBe(0n);
  });

  it('derives signed transaction changes', () => {
    expect(signedTransactionChange('DEBIT', 2500n)).toBe(2500n);
    expect(signedTransactionChange('CREDIT', 2500n)).toBe(-2500n);
    expect(signedTransactionChange('DEBIT', -2500n)).toBe(2500n);
  });
});

describe('balanceAsOf and currentBalance', () => {
  const opening = { openingBalanceMinor: 10000n, openingBalanceType: 'DEBIT', openingBalanceDate: '2026-01-10' };

  it('includes the opening balance only on or after its effective date', () => {
    expect(balanceAsOf(opening, 0n, 0n, '2026-01-09')).toBe(0n);
    expect(balanceAsOf(opening, 0n, 0n, '2026-01-10')).toBe(10000n);
    expect(balanceAsOf(opening, 0n, 0n, '2026-01-11')).toBe(10000n);
    expect(balanceAsOf(opening, 4000n, 1500n, '2026-01-09')).toBe(2500n);
    expect(balanceAsOf(opening, 4000n, 1500n, '2026-01-10')).toBe(12500n);
  });

  it('treats an opening balance without a date as always effective', () => {
    const noDate = { openingBalanceMinor: 5000n, openingBalanceType: 'CREDIT', openingBalanceDate: null };
    expect(balanceAsOf(noDate, 0n, 0n, '2025-01-01')).toBe(-5000n);
    expect(balanceAsOf(noDate, 0n, 0n, null)).toBe(-5000n);
  });

  it('currentBalance includes everything', () => {
    expect(currentBalance(opening, 3000n, 1000n)).toBe(12000n);
    expect(currentBalance({ ...opening, openingBalanceType: 'CREDIT' }, 3000n, 1000n)).toBe(-8000n);
  });
});

describe('compareLedgerTransactions', () => {
  it('orders by date, then creation time, then id', () => {
    const a = txn({ id: 'b', transactionDate: '2026-01-02', createdAt: '2026-01-02T10:00:00.000Z' });
    const b = txn({ id: 'a', transactionDate: '2026-01-02', createdAt: '2026-01-02T10:00:00.000Z' });
    const c = txn({ id: 'c', transactionDate: '2026-01-01', createdAt: '2026-01-05T10:00:00.000Z' });
    const d = txn({ id: 'd', transactionDate: '2026-01-02', createdAt: '2026-01-02T09:00:00.000Z' });

    expect([a, b, c, d].sort(compareLedgerTransactions).map((t) => t.id)).toEqual(['c', 'd', 'a', 'b']);
    expect(compareLedgerTransactions(a, a)).toBe(0);
  });
});

describe('buildLedger', () => {
  const baseTransactions = [
    txn({
      id: 't1',
      transactionDate: '2026-01-01',
      transactionType: 'DEBIT',
      amountMinor: 5000n,
      description: 'Same-day sale',
      createdAt: '2026-01-01T10:00:00.000Z',
    }),
    txn({
      id: 't2',
      transactionDate: '2026-01-02',
      transactionType: 'CREDIT',
      amountMinor: 3000n,
      description: 'Payment received',
      createdAt: '2026-01-02T09:00:00.000Z',
    }),
    txn({
      id: 't3',
      transactionDate: '2026-01-03',
      transactionType: 'DEBIT',
      amountMinor: 99900n,
      description: 'Deleted sale',
      createdAt: '2026-01-03T09:00:00.000Z',
      deletedAt: '2026-01-04T09:00:00.000Z',
    }),
  ];

  it('builds an all-dates ledger with the opening row first on its effective date', () => {
    const result = buildLedger({
      openingBalanceMinor: 10000n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-01-01',
      transactions: baseTransactions,
    });

    expect(result.originalOpeningBalanceMinor).toBe(10000n);
    expect(result.periodOpeningBalanceMinor).toBe(0n);
    expect(result.openingAdjustmentMinor).toBe(10000n);
    expect(result.openingBalanceMinor).toBe(10000n);
    expect(result.totalDebitMinor).toBe(5000n);
    expect(result.totalCreditMinor).toBe(3000n);
    expect(result.closingBalanceMinor).toBe(12000n);
    expect(result.closingKind.kind).toBe('RECEIVABLE');
    expect(result.transactionCount).toBe(2);
    expect(result.openingAdjustmentIncluded).toBe(true);

    expect(result.rows.map((r) => [r.kind, r.date, r.balanceMinor.toString()])).toEqual([
      ['OPENING', '2026-01-01', '10000'],
      ['TRANSACTION', '2026-01-01', '15000'],
      ['TRANSACTION', '2026-01-02', '12000'],
    ]);
    expect(result.rows[0].key).toBe('opening-balance');
    expect(result.rows[0].signedChangeMinor).toBe(10000n);
    expect(result.rows[1].debitMinor).toBe(5000n);
    expect(result.rows[1].creditMinor).toBe(0n);
    expect(result.rows[2].creditMinor).toBe(3000n);
    expect(result.rows[2].balanceKind).toBe('RECEIVABLE');
  });

  it('carries opening balance and earlier transactions into the period opening', () => {
    const result = buildLedger({
      openingBalanceMinor: 10000n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-01-01',
      transactions: baseTransactions,
      startDate: '2026-01-02',
      endDate: '2026-01-31',
    });

    expect(result.periodOpeningBalanceMinor).toBe(15000n);
    expect(result.openingAdjustmentIncluded).toBe(false);
    expect(result.openingAdjustmentMinor).toBe(0n);
    expect(result.openingBalanceMinor).toBe(15000n);
    expect(result.totalDebitMinor).toBe(0n);
    expect(result.totalCreditMinor).toBe(3000n);
    expect(result.closingBalanceMinor).toBe(12000n);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].transactionId).toBe('t2');
    expect(result.rows[0].balanceMinor).toBe(12000n);
    expect(result.transactionCount).toBe(1);
  });

  it('shows an opening balance effective inside the period exactly once', () => {
    const transactions = [
      txn({
        id: 'a',
        transactionDate: '2026-01-05',
        transactionType: 'DEBIT',
        amountMinor: 2000n,
        createdAt: '2026-01-05T08:00:00.000Z',
      }),
      txn({
        id: 'b',
        transactionDate: '2026-01-10',
        transactionType: 'CREDIT',
        amountMinor: 1000n,
        createdAt: '2026-01-10T08:00:00.000Z',
      }),
    ];

    const result = buildLedger({
      openingBalanceMinor: 5000n,
      openingBalanceType: 'CREDIT',
      openingBalanceDate: '2026-01-05',
      transactions,
      startDate: '2026-01-05',
      endDate: '2026-01-31',
    });

    expect(result.periodOpeningBalanceMinor).toBe(0n);
    expect(result.openingAdjustmentIncluded).toBe(true);
    expect(result.openingAdjustmentMinor).toBe(-5000n);
    expect(result.openingBalanceMinor).toBe(-5000n);
    expect(result.totalDebitMinor).toBe(2000n);
    expect(result.totalCreditMinor).toBe(1000n);
    expect(result.closingBalanceMinor).toBe(-4000n);
    expect(result.closingKind.kind).toBe('PAYABLE');
    expect(result.transactionCount).toBe(2);

    expect(result.rows.map((r) => [r.kind, r.date, r.balanceMinor.toString()])).toEqual([
      ['OPENING', '2026-01-05', '-5000'],
      ['TRANSACTION', '2026-01-05', '-3000'],
      ['TRANSACTION', '2026-01-10', '-4000'],
    ]);
    expect(result.rows[0].signedChangeMinor).toBe(-5000n);
    expect(result.rows[0].debitMinor).toBe(0n);
    expect(result.rows[0].creditMinor).toBe(0n);
  });

  it('excludes an opening balance dated after the end date', () => {
    const result = buildLedger({
      openingBalanceMinor: 5000n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-02-10',
      transactions: [
        txn({
          id: 'x1',
          transactionDate: '2026-01-20',
          transactionType: 'DEBIT',
          amountMinor: 1000n,
        }),
      ],
      endDate: '2026-01-31',
    });

    expect(result.openingAdjustmentIncluded).toBe(false);
    expect(result.openingBalanceMinor).toBe(0n);
    expect(result.closingBalanceMinor).toBe(1000n);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].transactionId).toBe('x1');
  });

  it('includes an opening balance effective after the start date with no end date', () => {
    const result = buildLedger({
      openingBalanceMinor: 7000n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-03-01',
      transactions: [
        txn({
          id: 'm1',
          transactionDate: '2026-02-15',
          transactionType: 'DEBIT',
          amountMinor: 2000n,
        }),
      ],
      startDate: '2026-02-01',
    });

    expect(result.periodOpeningBalanceMinor).toBe(0n);
    expect(result.openingAdjustmentIncluded).toBe(true);
    expect(result.openingAdjustmentMinor).toBe(7000n);
    expect(result.openingBalanceMinor).toBe(7000n);
    expect(result.totalDebitMinor).toBe(2000n);
    expect(result.closingBalanceMinor).toBe(9000n);
    expect(result.rows.map((r) => [r.kind, r.date, r.balanceMinor.toString()])).toEqual([
      ['TRANSACTION', '2026-02-15', '2000'],
      ['OPENING', '2026-03-01', '9000'],
    ]);
  });

  it('ignores soft-deleted transactions and computes zero state cleanly', () => {
    const deleted = txn({
      id: 'del',
      transactionDate: '2026-01-05',
      amountMinor: 50000n,
      deletedAt: '2026-01-06T00:00:00.000Z',
    });
    const result = buildLedger({
      openingBalanceMinor: 0n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: null,
      transactions: [deleted],
    });

    expect(result.rows).toHaveLength(0);
    expect(result.transactionCount).toBe(0);
    expect(result.closingBalanceMinor).toBe(0n);
    expect(result.closingKind.kind).toBe('SETTLED');
    expect(result.openingAdjustmentIncluded).toBe(false);
  });

  it('omits the opening row when there is no opening balance', () => {
    const result = buildLedger({
      openingBalanceMinor: 0n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-01-01',
      transactions: [txn({ id: 'n1', transactionType: 'CREDIT', amountMinor: 500n })],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].kind).toBe('TRANSACTION');
    expect(result.closingBalanceMinor).toBe(-500n);
    expect(result.closingKind.kind).toBe('PAYABLE');
  });

  it('orders same-date transactions by creation time then id', () => {
    const result = buildLedger({
      openingBalanceMinor: 0n,
      openingBalanceType: 'DEBIT',
      openingBalanceDate: null,
      transactions: [
        txn({ id: 'b', createdAt: '2026-01-01T10:00:00.000Z', amountMinor: 100n }),
        txn({ id: 'a', createdAt: '2026-01-01T10:00:00.000Z', amountMinor: 200n }),
        txn({ id: 'z', createdAt: '2026-01-01T09:00:00.000Z', amountMinor: 300n }),
      ],
    });
    expect(result.rows.map((r) => [r.transactionId, r.balanceMinor.toString()])).toEqual([
      ['z', '300'],
      ['a', '500'],
      ['b', '600'],
    ]);
  });
});

describe('aggregateOutstanding', () => {
  it('aggregates each party independently into receivables and payables', () => {
    expect(aggregateOutstanding([10000n, -4000n, 0n, -6000n, 2500n])).toEqual({
      receivablesMinor: 12500n,
      payablesMinor: 10000n,
      netOutstandingMinor: 2500n,
    });
  });

  it('does not net a party payable against another party receivable', () => {
    const result = aggregateOutstanding([-5000n, 5000n]);
    expect(result.receivablesMinor).toBe(5000n);
    expect(result.payablesMinor).toBe(5000n);
    expect(result.netOutstandingMinor).toBe(0n);
  });

  it('handles an empty list', () => {
    expect(aggregateOutstanding([])).toEqual({ receivablesMinor: 0n, payablesMinor: 0n, netOutstandingMinor: 0n });
  });
});
