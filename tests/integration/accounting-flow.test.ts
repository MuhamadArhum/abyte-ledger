import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnectPrisma, prisma } from '@/lib/prisma';
import {
  archiveParty,
  createParty,
  deleteParty,
  getParty,
  getPartyOptions,
  listParties,
  restoreParty,
  updateParty,
} from '@/services/party.service';
import {
  createTransaction,
  listTransactions,
  requireTransaction,
  restoreTransaction,
  softDeleteTransaction,
  updateTransaction,
} from '@/services/transaction.service';
import { listChangeHistory } from '@/services/history.service';
import { partyListQuerySchema } from '@/validations/party';
import { transactionListQuerySchema } from '@/validations/transaction';
import { expectAppError, makeParty, makeTransaction, nextIdempotencyKey, resetDatabase } from './helpers';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectPrisma();
});

describe('party lifecycle', () => {
  it('creates parties with sequential codes and audit history', async () => {
    const first = await createParty(makeParty({ name: 'Ali Traders', phone: '+92 300 1234567', email: 'ali@example.com' }));
    const second = await createParty(makeParty({ name: 'Bilal Suppliers', accountType: 'SUPPLIER' }));

    expect(first.partyCode).toBe('PTY-000001');
    expect(second.partyCode).toBe('PTY-000002');
    expect(first.name).toBe('Ali Traders');
    expect(first.phone).toBe('+92 300 1234567');
    expect(first.email).toBe('ali@example.com');
    expect(first.openingBalanceMinor).toBe('0');
    expect(first.balanceMinor).toBe('0');
    expect(first.balanceKind).toBe('SETTLED');
    expect(first.transactionCount).toBe(0);

    const history = await listChangeHistory({ entityType: 'PARTY', page: 1, pageSize: 20 });
    expect(history.total).toBe(2);
    expect(history.items.every((h) => h.action === 'CREATE' && h.entityType === 'PARTY')).toBe(true);
    expect(history.items.map((h) => h.entityId)).toEqual(expect.arrayContaining([first.id, second.id]));
  });

  it('derives signed balances from debit and credit opening balances', async () => {
    const receivable = await createParty(
      makeParty({ name: 'Receivable Party', openingBalance: '2,500.50', openingBalanceType: 'DEBIT', openingBalanceDate: '2026-01-01' }),
    );
    const payable = await createParty(
      makeParty({ name: 'Payable Party', openingBalance: '700', openingBalanceType: 'CREDIT', openingBalanceDate: '2026-01-01' }),
    );

    expect(receivable.openingBalanceMinor).toBe('250050');
    expect(receivable.openingBalanceType).toBe('DEBIT');
    expect(receivable.balanceMinor).toBe('250050');
    expect(receivable.balanceKind).toBe('RECEIVABLE');

    expect(payable.openingBalanceMinor).toBe('70000');
    expect(payable.openingBalanceType).toBe('CREDIT');
    expect(payable.balanceMinor).toBe('-70000');
    expect(payable.balanceKind).toBe('PAYABLE');

    const fetched = await getParty(receivable.id);
    expect(fetched?.balanceMinor).toBe('250050');
    expect(await getParty('does-not-exist')).toBeNull();
  });

  it('updates party details and prevents moving the opening balance date after existing transactions', async () => {
    const party = await createParty(makeParty({ name: 'Original Name' }));
    await createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-10', amount: '500' }));

    const blocked = await expectAppError(
      () =>
        updateParty(
          party.id,
          makeParty({
            name: 'Original Name',
            openingBalance: '1000',
            openingBalanceDate: '2026-01-15',
            openingBalanceType: 'DEBIT',
          }),
        ),
      { status: 400, code: 'VALIDATION_ERROR' },
    );
    expect(blocked.fieldErrors?.openingBalanceDate?.[0]).toContain('opening balance date cannot be after');

    const updated = await updateParty(
      party.id,
      makeParty({
        name: 'Updated Name',
        phone: '03001234567',
        notes: 'Updated notes',
        openingBalance: '1000',
        openingBalanceDate: '2026-01-05',
        openingBalanceType: 'DEBIT',
      }),
    );
    expect(updated.name).toBe('Updated Name');
    expect(updated.phone).toBe('03001234567');
    expect(updated.notes).toBe('Updated notes');
    expect(updated.balanceMinor).toBe('150000'); // 1000.00 + 500.00

    const history = await listChangeHistory({ entityType: 'PARTY', page: 1, pageSize: 20 });
    expect(history.items.some((h) => h.action === 'UPDATE' && h.entityId === party.id)).toBe(true);

    await expectAppError(() => updateParty('missing-id', makeParty()), { status: 404, code: 'NOT_FOUND' });
  });

  it('archives and restores parties idempotently and filters lists/options', async () => {
    const active = await createParty(
      makeParty({ name: 'Alpha Customer', openingBalance: '1000', openingBalanceDate: '2026-01-01', accountType: 'CUSTOMER' }),
    );
    const other = await createParty(
      makeParty({ name: 'Beta Supplier', openingBalance: '500', openingBalanceType: 'CREDIT', openingBalanceDate: '2026-01-01', accountType: 'SUPPLIER' }),
    );
    const settled = await createParty(makeParty({ name: 'Gamma Settled' }));

    const archived = await archiveParty(active.id);
    expect(archived.status).toBe('ARCHIVED');
    // Idempotent archive does not record a second history entry.
    await archiveParty(active.id);

    const activeList = await listParties(partyListQuerySchema.parse({ status: 'ACTIVE', pageSize: '20' }));
    expect(activeList.items.map((p) => p.name)).toEqual(expect.arrayContaining(['Beta Supplier', 'Gamma Settled']));
    expect(activeList.items.some((p) => p.id === active.id)).toBe(false);

    const archivedList = await listParties(partyListQuerySchema.parse({ status: 'ARCHIVED', pageSize: '20' }));
    expect(archivedList.items.map((p) => p.id)).toEqual([active.id]);

    // Balance and account type filters
    const receivables = await listParties(partyListQuerySchema.parse({ balance: 'RECEIVABLE', status: 'ALL' }));
    expect(receivables.items.map((p) => p.id)).toEqual([active.id]);
    const payables = await listParties(partyListQuerySchema.parse({ balance: 'PAYABLE', status: 'ALL' }));
    expect(payables.items.map((p) => p.id)).toEqual([other.id]);
    const settledOnly = await listParties(partyListQuerySchema.parse({ balance: 'SETTLED', status: 'ALL' }));
    expect(settledOnly.items.map((p) => p.id)).toEqual([settled.id]);
    const suppliers = await listParties(partyListQuerySchema.parse({ accountType: 'SUPPLIER', status: 'ALL' }));
    expect(suppliers.items.map((p) => p.id)).toEqual([other.id]);
    const search = await listParties(partyListQuerySchema.parse({ q: 'alpha', status: 'ALL' }));
    expect(search.items.map((p) => p.id)).toEqual([active.id]);

    // Options: archived excluded by default, included on request.
    const optionsDefault = await getPartyOptions({});
    expect(optionsDefault.some((p) => p.id === active.id)).toBe(false);
    expect(optionsDefault.some((p) => p.id === other.id)).toBe(true);
    const optionsArchived = await getPartyOptions({ includeArchived: true });
    expect(optionsArchived.some((p) => p.id === active.id && p.status === 'ARCHIVED')).toBe(true);
    const optionsSearch = await getPartyOptions({ q: 'beta' });
    expect(optionsSearch.map((p) => p.id)).toEqual([other.id]);

    // Restore
    const restored = await restoreParty(active.id);
    expect(restored.status).toBe('ACTIVE');
    await restoreParty(active.id); // idempotent

    const history = await listChangeHistory({ entityType: 'PARTY', page: 1, pageSize: 50 });
    const forParty = history.items.filter((h) => h.entityId === active.id);
    expect(forParty.filter((h) => h.action === 'ARCHIVE')).toHaveLength(1);
    expect(forParty.filter((h) => h.action === 'UNARCHIVE')).toHaveLength(1);

    await expectAppError(() => archiveParty('missing-id'), { status: 404, code: 'NOT_FOUND' });
    await expectAppError(() => restoreParty('missing-id'), { status: 404, code: 'NOT_FOUND' });
  });

  it('blocks deleting parties with transactions or an opening balance, and deletes clean parties', async () => {
    const withOpening = await createParty(
      makeParty({ name: 'Opening Only', openingBalance: '100', openingBalanceDate: '2026-01-01' }),
    );
    const openingError = await expectAppError(() => deleteParty(withOpening.id), {
      status: 409,
      code: 'PARTY_HAS_OPENING_BALANCE',
    });
    expect(openingError.message).toContain('non-zero opening balance');

    const withTxn = await createParty(makeParty({ name: 'Has Transaction' }));
    const txn = (await createTransaction(makeTransaction(withTxn.id, { amount: '250' }))).transaction;
    const txnError = await expectAppError(() => deleteParty(withTxn.id), {
      status: 409,
      code: 'PARTY_HAS_TRANSACTIONS',
    });
    expect(txnError.message).toContain('financial transactions');

    // Even a soft-deleted transaction prevents deletion.
    await softDeleteTransaction(txn.id);
    await expectAppError(() => deleteParty(withTxn.id), { status: 409, code: 'PARTY_HAS_TRANSACTIONS' });

    const clean = await createParty(makeParty({ name: 'Clean Party' }));
    await deleteParty(clean.id);
    expect(await getParty(clean.id)).toBeNull();

    const history = await listChangeHistory({ entityType: 'PARTY', page: 1, pageSize: 50 });
    const deleteEntry = history.items.find((h) => h.action === 'DELETE' && h.entityId === clean.id);
    expect(deleteEntry).toBeDefined();
    expect(deleteEntry?.previousData).toContain('Clean Party');

    await expectAppError(() => deleteParty('missing-id'), { status: 404, code: 'NOT_FOUND' });
  });
});

describe('transaction lifecycle and balances', () => {
  it('creates debit and credit transactions and keeps party balances accurate', async () => {
    const party = await createParty(
      makeParty({ name: 'Ledger Party', openingBalance: '1000', openingBalanceType: 'DEBIT', openingBalanceDate: '2026-01-01' }),
    );

    const debit = await createTransaction(
      makeTransaction(party.id, {
        transactionDate: '2026-01-05',
        transactionType: 'DEBIT',
        amount: '500.25',
        description: 'Sale invoice',
        referenceNumber: 'INV-001',
        paymentMethod: 'CASH',
      }),
    );
    expect(debit.created).toBe(true);
    expect(debit.transaction.transactionNumber).toBe('TRX-000001');
    expect(debit.transaction.amountMinor).toBe('50025');
    expect(debit.transaction.party.name).toBe('Ledger Party');
    expect(debit.transaction.referenceNumber).toBe('INV-001');
    expect(debit.transaction.paymentMethod).toBe('CASH');

    let partyDto = await getParty(party.id);
    expect(partyDto?.balanceMinor).toBe('150025');
    expect(partyDto?.balanceKind).toBe('RECEIVABLE');
    expect(partyDto?.totalDebitMinor).toBe('50025');
    expect(partyDto?.transactionCount).toBe(1);

    const credit = await createTransaction(
      makeTransaction(party.id, {
        transactionDate: '2026-01-06',
        transactionType: 'CREDIT',
        amount: '2000.25',
        description: 'Payment made',
        paymentMethod: 'BANK_TRANSFER',
      }),
    );
    expect(credit.transaction.transactionNumber).toBe('TRX-000002');

    partyDto = await getParty(party.id);
    // 1000.00 + 500.25 - 2000.25 = -500.00
    expect(partyDto?.balanceMinor).toBe('-50000');
    expect(partyDto?.balanceKind).toBe('PAYABLE');
    expect(partyDto?.totalDebitMinor).toBe('50025');
    expect(partyDto?.totalCreditMinor).toBe('200025');
    expect(partyDto?.transactionCount).toBe(2);
  });

  it('is idempotent for retried submissions with the same idempotency key', async () => {
    const party = await createParty(makeParty({ name: 'Idempotent Party' }));
    const key = nextIdempotencyKey('stable');
    const input = makeTransaction(party.id, { amount: '750', idempotencyKey: key, description: 'First submission' });

    const first = await createTransaction(input);
    expect(first.created).toBe(true);

    // Retry with the same key (even with changed payload) returns the original record.
    const retry = await createTransaction(
      makeTransaction(party.id, { amount: '999', idempotencyKey: key, description: 'Retry payload' }),
    );
    expect(retry.created).toBe(false);
    expect(retry.transaction.id).toBe(first.transaction.id);
    expect(retry.transaction.amountMinor).toBe('75000');
    expect(retry.transaction.description).toBe('First submission');

    const count = await prisma.transaction.count();
    expect(count).toBe(1);

    // Sequence was consumed only once.
    const next = await createTransaction(makeTransaction(party.id, { amount: '10' }));
    expect(next.transaction.transactionNumber).toBe('TRX-000002');
  });

  it('rejects transactions for archived or missing parties and before the opening balance date', async () => {
    const party = await createParty(
      makeParty({ name: 'Dated Party', openingBalance: '100', openingBalanceDate: '2026-01-10' }),
    );

    const beforeOpening = await expectAppError(
      () => createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-09' })),
      { status: 400, code: 'VALIDATION_ERROR' },
    );
    expect(beforeOpening.fieldErrors?.transactionDate?.[0]).toContain("opening balance date");

    // Same day as opening balance is allowed.
    const sameDay = await createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-10' }));
    expect(sameDay.created).toBe(true);

    await expectAppError(() => createTransaction(makeTransaction('missing-party')), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });

    await archiveParty(party.id);
    await expectAppError(() => createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-20' })), {
      status: 409,
      code: 'PARTY_ARCHIVED',
    });

    await restoreParty(party.id);
    const allowed = await createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-20' }));
    expect(allowed.created).toBe(true);
  });

  it('soft-deletes and restores transactions, excluding deleted records from balances and default lists', async () => {
    const party = await createParty(makeParty({ name: 'Soft Delete Party' }));
    const txn = (
      await createTransaction(
        makeTransaction(party.id, { amount: '800', description: 'To be deleted', transactionDate: '2026-01-05' }),
      )
    ).transaction;
    await createTransaction(makeTransaction(party.id, { amount: '200', description: 'Remains active', transactionDate: '2026-01-06' }));

    expect((await getParty(party.id))?.balanceMinor).toBe('100000');

    const deleted = await softDeleteTransaction(txn.id);
    expect(deleted.deletedAt).not.toBeNull();

    // Idempotent delete keeps the original deletion timestamp.
    const deletedAgain = await softDeleteTransaction(txn.id);
    expect(deletedAgain.deletedAt).toBe(deleted.deletedAt);

    let partyDto = await getParty(party.id);
    expect(partyDto?.balanceMinor).toBe('20000');
    expect(partyDto?.transactionCount).toBe(1);
    expect(partyDto?.totalDebitMinor).toBe('20000');

    const activeList = await listTransactions(transactionListQuerySchema.parse({ pageSize: '10' }));
    expect(activeList.total).toBe(1);
    expect(activeList.items[0].description).toBe('Remains active');
    expect(activeList.totals).toEqual({ debitMinor: '20000', creditMinor: '0', count: 1 });

    const deletedList = await listTransactions(transactionListQuerySchema.parse({ view: 'deleted', pageSize: '10' }));
    expect(deletedList.total).toBe(1);
    expect(deletedList.items[0].id).toBe(txn.id);

    const allList = await listTransactions(transactionListQuerySchema.parse({ view: 'all', pageSize: '10' }));
    expect(allList.total).toBe(2);
    expect(allList.totals).toEqual({ debitMinor: '100000', creditMinor: '0', count: 2 });

    // Editing a deleted transaction is blocked.
    await expectAppError(
      () => updateTransaction(txn.id, makeTransaction(party.id, { amount: '900' })),
      { status: 409, code: 'TRANSACTION_DELETED' },
    );

    // Restoring brings it back.
    const restored = await restoreTransaction(txn.id);
    expect(restored.deletedAt).toBeNull();
    // Idempotent restore on an active transaction.
    const restoredAgain = await restoreTransaction(txn.id);
    expect(restoredAgain.deletedAt).toBeNull();

    partyDto = await getParty(party.id);
    expect(partyDto?.balanceMinor).toBe('100000');
    expect(partyDto?.transactionCount).toBe(2);

    const history = await listChangeHistory({ entityType: 'TRANSACTION', page: 1, pageSize: 50 });
    const forTxn = history.items.filter((h) => h.entityId === txn.id);
    expect(forTxn.filter((h) => h.action === 'DELETE')).toHaveLength(1);
    expect(forTxn.filter((h) => h.action === 'RESTORE')).toHaveLength(1);
  });

  it('re-validates the opening balance date when restoring a deleted transaction', async () => {
    const party = await createParty(makeParty({ name: 'Restore Guard' }));
    const txn = (
      await createTransaction(makeTransaction(party.id, { transactionDate: '2026-01-05', amount: '300' }))
    ).transaction;
    await softDeleteTransaction(txn.id);

    // With no active transactions, the opening balance date can be moved forward.
    await updateParty(
      party.id,
      makeParty({ name: 'Restore Guard', openingBalance: '100', openingBalanceDate: '2026-01-10', openingBalanceType: 'DEBIT' }),
    );

    const blocked = await expectAppError(() => restoreTransaction(txn.id), { status: 400, code: 'VALIDATION_ERROR' });
    expect(blocked.fieldErrors?.transactionDate).toBeDefined();

    // The transaction remains deleted.
    const stillDeleted = await requireTransaction(txn.id);
    expect(stillDeleted.deletedAt).not.toBeNull();
  });

  it('updates transactions, records history and validates party/date rules', async () => {
    const partyA = await createParty(makeParty({ name: 'Party A' }));
    const partyB = await createParty(makeParty({ name: 'Party B' }));
    const archivedB = await createParty(makeParty({ name: 'Archived B' }));
    await archiveParty(archivedB.id);

    const created = (
      await createTransaction(makeTransaction(partyA.id, { amount: '400', transactionType: 'DEBIT', transactionDate: '2026-01-12' }))
    ).transaction;

    const updated = await updateTransaction(
      created.id,
      makeTransaction(partyB.id, {
        amount: '425.50',
        transactionType: 'CREDIT',
        transactionDate: '2026-01-13',
        description: 'Corrected entry',
        referenceNumber: 'REF-9',
        paymentMethod: 'CHEQUE',
      }),
    );
    expect(updated.id).toBe(created.id);
    expect(updated.transactionNumber).toBe(created.transactionNumber);
    expect(updated.partyId).toBe(partyB.id);
    expect(updated.party.name).toBe('Party B');
    expect(updated.amountMinor).toBe('42550');
    expect(updated.transactionType).toBe('CREDIT');
    expect(updated.description).toBe('Corrected entry');
    expect(updated.referenceNumber).toBe('REF-9');
    expect(updated.paymentMethod).toBe('CHEQUE');

    expect((await getParty(partyA.id))?.balanceMinor).toBe('0');
    expect((await getParty(partyB.id))?.balanceMinor).toBe('-42550');

    // Moving a transaction to an archived party is blocked.
    await expectAppError(
      () => updateTransaction(created.id, makeTransaction(archivedB.id, { amount: '100' })),
      { status: 409, code: 'PARTY_ARCHIVED' },
    );

    // Archived party's existing transaction can still be edited in place, but date rules apply.
    await archiveParty(partyB.id);
    const inPlace = await updateTransaction(
      created.id,
      makeTransaction(partyB.id, { amount: '500', transactionType: 'CREDIT', transactionDate: '2026-01-13' }),
    );
    expect(inPlace.amountMinor).toBe('50000');

    await expectAppError(() => updateTransaction('missing-id', makeTransaction(partyA.id)), {
      status: 404,
      code: 'NOT_FOUND',
    });

    const history = await listChangeHistory({ entityType: 'TRANSACTION', page: 1, pageSize: 50 });
    expect(history.items.filter((h) => h.action === 'UPDATE' && h.entityId === created.id).length).toBeGreaterThanOrEqual(1);
  });

  it('supports searching, filtering, sorting and pagination on transactions', async () => {
    const ali = await createParty(makeParty({ name: 'Ali Hardware' }));
    const bilal = await createParty(makeParty({ name: 'Bilal Electric' }));

    await createTransaction(
      makeTransaction(ali.id, {
        transactionDate: '2026-01-05',
        transactionType: 'DEBIT',
        amount: '1500',
        description: 'Invoice for cement',
        referenceNumber: 'INV-100',
        paymentMethod: 'CASH',
      }),
    );
    await createTransaction(
      makeTransaction(ali.id, {
        transactionDate: '2026-01-20',
        transactionType: 'CREDIT',
        amount: '500',
        description: 'Cash received',
        paymentMethod: 'CASH',
      }),
    );
    await createTransaction(
      makeTransaction(bilal.id, {
        transactionDate: '2026-02-01',
        transactionType: 'DEBIT',
        amount: '250',
        description: 'Wire purchase',
        paymentMethod: 'ONLINE_PAYMENT',
      }),
    );

    const all = await listTransactions(transactionListQuerySchema.parse({ pageSize: '10' }));
    expect(all.total).toBe(3);
    expect(all.totals).toEqual({ debitMinor: '175000', creditMinor: '50000', count: 3 });
    // Default sort: transactionDate desc
    expect(all.items.map((t) => t.transactionDate)).toEqual(['2026-02-01', '2026-01-20', '2026-01-05']);

    const byParty = await listTransactions(transactionListQuerySchema.parse({ partyId: ali.id, pageSize: '10' }));
    expect(byParty.total).toBe(2);
    expect(byParty.totals).toEqual({ debitMinor: '150000', creditMinor: '50000', count: 2 });

    const credits = await listTransactions(transactionListQuerySchema.parse({ type: 'CREDIT', pageSize: '10' }));
    expect(credits.total).toBe(1);
    expect(credits.items[0].description).toBe('Cash received');

    const online = await listTransactions(
      transactionListQuerySchema.parse({ paymentMethod: 'ONLINE_PAYMENT', pageSize: '10' }),
    );
    expect(online.total).toBe(1);
    expect(online.items[0].party.name).toBe('Bilal Electric');

    const byDate = await listTransactions(
      transactionListQuerySchema.parse({ startDate: '2026-01-01', endDate: '2026-01-31', pageSize: '10' }),
    );
    expect(byDate.total).toBe(2);

    const byAmount = await listTransactions(
      transactionListQuerySchema.parse({ minAmount: '500', maxAmount: '1500', pageSize: '10' }),
    );
    expect(byAmount.total).toBe(2);

    const bySearch = await listTransactions(transactionListQuerySchema.parse({ q: 'cement', pageSize: '10' }));
    expect(bySearch.total).toBe(1);
    expect(bySearch.items[0].referenceNumber).toBe('INV-100');

    const byPartyName = await listTransactions(transactionListQuerySchema.parse({ q: 'Bilal', pageSize: '10' }));
    expect(byPartyName.total).toBe(1);

    const asc = await listTransactions(
      transactionListQuerySchema.parse({ sortBy: 'amount', sortDir: 'asc', pageSize: '10' }),
    );
    expect(asc.items.map((t) => t.amountMinor)).toEqual(['25000', '50000', '150000']);

    const page1 = await listTransactions(transactionListQuerySchema.parse({ pageSize: '10', page: '1' }));
    expect(page1.page).toBe(1);
    const sortedByNumber = await listTransactions(
      transactionListQuerySchema.parse({ sortBy: 'transactionNumber', sortDir: 'desc', pageSize: '10' }),
    );
    expect(sortedByNumber.items.map((t) => t.transactionNumber)).toEqual(['TRX-000003', 'TRX-000002', 'TRX-000001']);
  });
});
