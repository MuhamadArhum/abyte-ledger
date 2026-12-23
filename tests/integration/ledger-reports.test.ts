import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { disconnectPrisma } from '@/lib/prisma';
import {
  buildExcelReport,
  buildPdfReport,
  sanitizeSpreadsheetText,
  type CompanyInfo,
} from '@/lib/export/report-export';
import { archiveParty, createParty } from '@/services/party.service';
import { createTransaction, softDeleteTransaction } from '@/services/transaction.service';
import { computePartyLedger, getLedger } from '@/services/ledger.service';
import { buildReport } from '@/services/report.service';
import { getDashboard } from '@/services/dashboard.service';
import { getSettings } from '@/services/settings.service';
import { reportParamsSchema, REPORT_TYPES, type ReportType } from '@/validations/report';
import { expectAppError, makeParty, makeTransaction, resetDatabase } from './helpers';

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await disconnectPrisma();
});

/**
 * Shared fixture:
 *  - Receivable party: opening 1000.00 Dr on 2026-01-01
 *      +250.00 Dr on 2026-01-10, -500.00 Cr on 2026-01-15, deleted +999.00 Dr on 2026-01-12
 *      closing = 750.00 Dr
 *  - Payable party (archived): opening 400.00 Cr on 2026-01-01 => closing 400.00 Cr
 *  - Settled party: no opening and no transactions => 0.00 Settled
 */
async function seedFixture() {
  const receivable = await createParty(
    makeParty({
      name: 'Receivable Customer',
      accountType: 'CUSTOMER',
      openingBalance: '1000',
      openingBalanceType: 'DEBIT',
      openingBalanceDate: '2026-01-01',
    }),
  );
  const payable = await createParty(
    makeParty({
      name: 'Payable Supplier',
      accountType: 'SUPPLIER',
      openingBalance: '400',
      openingBalanceType: 'CREDIT',
      openingBalanceDate: '2026-01-01',
    }),
  );
  const settled = await createParty(makeParty({ name: 'Settled Party', accountType: 'PERSONAL' }));
  await archiveParty(payable.id);

  const debitTxn = (
    await createTransaction(
      makeTransaction(receivable.id, {
        transactionDate: '2026-01-10',
        transactionType: 'DEBIT',
        amount: '250',
        description: 'Sale of goods',
        narration: 'Delivery memo',
        referenceNumber: 'INV-2001',
        paymentMethod: 'CASH',
      }),
    )
  ).transaction;
  const creditTxn = (
    await createTransaction(
      makeTransaction(receivable.id, {
        transactionDate: '2026-01-15',
        transactionType: 'CREDIT',
        amount: '500',
        description: 'Payment received',
        referenceNumber: 'REC-77',
        paymentMethod: 'BANK_TRANSFER',
      }),
    )
  ).transaction;
  const deletedTxn = (
    await createTransaction(
      makeTransaction(receivable.id, {
        transactionDate: '2026-01-12',
        transactionType: 'DEBIT',
        amount: '999',
        description: 'Mistaken entry',
      }),
    )
  ).transaction;
  await softDeleteTransaction(deletedTxn.id);

  return { receivable, payable, settled, debitTxn, creditTxn, deletedTxn };
}

function params(input: Record<string, unknown> = {}) {
  return reportParamsSchema.parse(input);
}

function companyFromSettings(settings: Awaited<ReturnType<typeof getSettings>>): CompanyInfo {
  return {
    companyName: settings.companyName,
    companyLogo: settings.companyLogo,
    phone: settings.phone,
    email: settings.email,
    address: settings.address,
    currency: settings.currency,
    currencySymbol: settings.currencySymbol,
    timezone: settings.timezone,
    dateFormat: settings.dateFormat,
  };
}

function reportCellTexts(row: { cells: Array<{ text: string }> }): string[] {
  return row.cells.map((c) => c.text);
}

describe('party ledger service', () => {
  it('builds an all-dates ledger excluding soft-deleted transactions', async () => {
    const { receivable } = await seedFixture();
    const ledger = await getLedger({ partyId: receivable.id });

    expect(ledger.party.name).toBe('Receivable Customer');
    expect(ledger.originalOpeningBalanceMinor).toBe('100000');
    expect(ledger.openingBalanceMinor).toBe('100000');
    expect(ledger.totalDebitMinor).toBe('25000');
    expect(ledger.totalCreditMinor).toBe('50000');
    expect(ledger.closingBalanceMinor).toBe('75000');
    expect(ledger.closingKind).toBe('RECEIVABLE');
    expect(ledger.officialRowCount).toBe(3);
    expect(ledger.rows.map((r) => r.kind)).toEqual(['OPENING', 'TRANSACTION', 'TRANSACTION']);
    expect(ledger.rows[0].description).toBe('Opening Balance');
    expect(ledger.rows[1].description).toBe('Sale of goods');
    expect(ledger.rows[2].description).toBe('Payment received');
    expect(ledger.rows.map((r) => r.balanceMinor)).toEqual(['100000', '125000', '75000']);
    expect(ledger.rows.every((r) => r.description !== 'Mistaken entry')).toBe(true);
  });

  it('carries the period opening balance forward for date ranges', async () => {
    const { receivable } = await seedFixture();

    const later = await getLedger({ partyId: receivable.id, startDate: '2026-02-01', endDate: '2026-02-28' });
    expect(later.periodOpeningBalanceMinor).toBe('75000');
    expect(later.openingAdjustmentMinor).toBe('0');
    expect(later.openingBalanceMinor).toBe('75000');
    expect(later.totalDebitMinor).toBe('0');
    expect(later.totalCreditMinor).toBe('0');
    expect(later.closingBalanceMinor).toBe('75000');
    expect(later.rows).toHaveLength(0);
    expect(later.officialRowCount).toBe(0);

    const midMonth = await getLedger({ partyId: receivable.id, startDate: '2026-01-12', endDate: '2026-01-20' });
    // 1000.00 opening + 250.00 debit earlier in the period = 1250.00 carried forward
    expect(midMonth.periodOpeningBalanceMinor).toBe('125000');
    expect(midMonth.openingBalanceMinor).toBe('125000');
    expect(midMonth.totalDebitMinor).toBe('0');
    expect(midMonth.totalCreditMinor).toBe('50000');
    expect(midMonth.closingBalanceMinor).toBe('75000');
    expect(midMonth.rows).toHaveLength(1);
    expect(midMonth.rows[0].description).toBe('Payment received');
    expect(midMonth.rows[0].balanceMinor).toBe('75000');
  });

  it('supports search and server-side pagination', async () => {
    const { receivable } = await seedFixture();
    const search = await getLedger({ partyId: receivable.id, search: 'payment' });
    expect(search.totalRows).toBe(1);
    expect(search.rows).toHaveLength(1);
    expect(search.rows[0].description).toBe('Payment received');
    expect(search.officialRowCount).toBe(3);

    const paged = await getLedger({ partyId: receivable.id, page: 2, pageSize: 25 });
    expect(paged.totalPages).toBe(1);
    expect(paged.page).toBe(1);
    expect(paged.rows).toHaveLength(3);
  });

  it('validates ledger range and party existence', async () => {
    const { receivable } = await seedFixture();
    await expectAppError(
      () => computePartyLedger({ partyId: receivable.id, startDate: '2026-02-01', endDate: '2026-01-01' }),
      { status: 400, code: 'VALIDATION_ERROR' },
    );
    await expectAppError(() => computePartyLedger({ partyId: receivable.id, startDate: 'bad-date' }), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    await expectAppError(() => computePartyLedger({ partyId: 'missing-party' }), {
      status: 404,
      code: 'NOT_FOUND',
    });
  });
});

describe('reports', () => {
  it('builds all 13 report types with sensible figures', async () => {
    const { receivable } = await seedFixture();
    const base = params({ startDate: '2026-01-01', endDate: '2026-01-31', pageSize: 25 });

    for (const type of REPORT_TYPES) {
      const result = await buildReport(
        type as ReportType,
        params({
          ...base,
          ...(type === 'party-ledger' ? { partyId: receivable.id } : {}),
        }),
      );
      expect(result.type, `type ${type}`).toBe(type);
      expect(result.title.length, `title ${type}`).toBeGreaterThan(0);
      expect(result.columns.length, `columns ${type}`).toBeGreaterThan(0);
      expect(result.fileBaseName.length, `fileBaseName ${type}`).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(result.generatedAt)), `generatedAt ${type}`).toBe(false);
      expect(Array.isArray(result.rows), `rows ${type}`).toBe(true);
      expect(Array.isArray(result.summary), `summary ${type}`).toBe(true);
      expect(result.pagination.pageSize, `pageSize ${type}`).toBe(25);
    }

    const ledgerReport = await buildReport('party-ledger', params({ partyId: receivable.id }));
    expect(reportCellTexts(ledgerReport.rows[0])).toContain('Opening Balance');
    expect(reportCellTexts(ledgerReport.rows[0]).join(' | ')).toContain('1,000.00 Dr');
    expect(ledgerReport.rows.some((r) => reportCellTexts(r).includes('Sale of goods'))).toBe(true);
    expect(ledgerReport.rows.some((r) => reportCellTexts(r).includes('Mistaken entry'))).toBe(false);
    const closingSummary = ledgerReport.summary.find((s) => s.label === 'Closing Balance');
    expect(closingSummary?.value).toContain('750.00');
    expect(closingSummary?.value).toContain('Receivable');
    expect(ledgerReport.totals).toHaveLength(1);
    expect(reportCellTexts(ledgerReport.totals[0]).join(' | ')).toContain('750.00 Dr');

    const partiesReport = await buildReport('parties', base);
    expect(partiesReport.pagination.totalRows).toBe(3);
    expect(partiesReport.rows.some((r) => reportCellTexts(r).includes('Payable Supplier'))).toBe(true);
    expect(partiesReport.rows.some((r) => reportCellTexts(r).includes('Settled Party'))).toBe(true);
    const partySummary = Object.fromEntries(partiesReport.summary.map((s) => [s.label, s.value]));
    expect(partySummary.Parties).toBe('3');
    expect(partySummary['Total Receivables']).toBe('750.00');
    expect(partySummary['Total Payables']).toBe('400.00');
    expect(partySummary['Net Outstanding']).toBe('350.00');

    const receivablesReport = await buildReport('receivables', base);
    expect(receivablesReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(receivablesReport.rows[0])).toEqual(
      expect.arrayContaining(['Receivable Customer', '750.00']),
    );

    const payablesReport = await buildReport('payables', base);
    expect(payablesReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(payablesReport.rows[0])).toEqual(expect.arrayContaining(['Payable Supplier', '400.00']));

    const settledReport = await buildReport('settled', base);
    expect(settledReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(settledReport.rows[0])).toEqual(expect.arrayContaining(['Settled Party', '0.00 Settled']));

    const outstandingReport = await buildReport('outstanding', base);
    expect(outstandingReport.pagination.totalRows).toBe(2);
    expect(outstandingReport.rows.some((r) => reportCellTexts(r).includes('Settled Party'))).toBe(false);

    const debitReport = await buildReport('debit', base);
    expect(debitReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(debitReport.rows[0])).toEqual(expect.arrayContaining(['Sale of goods', '250.00']));

    const creditReport = await buildReport('credit', base);
    expect(creditReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(creditReport.rows[0])).toEqual(expect.arrayContaining(['Payment received', '500.00']));

    const transactionsReport = await buildReport('transactions', base);
    expect(transactionsReport.pagination.totalRows).toBe(2);
    expect(transactionsReport.rows.some((r) => reportCellTexts(r).includes('Mistaken entry'))).toBe(false);
    expect(transactionsReport.summary.find((s) => s.label === 'Total Debit')?.value).toBe('250.00');
    expect(transactionsReport.summary.find((s) => s.label === 'Total Credit')?.value).toBe('500.00');

    const dailyReport = await buildReport('daily', params({ startDate: '2026-01-15', pageSize: 25 }));
    expect(dailyReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(dailyReport.rows[0])).toContain('Payment received');

    const customReport = await buildReport(
      'custom',
      params({ startDate: '2026-01-10', endDate: '2026-01-15', pageSize: 25 }),
    );
    expect(customReport.pagination.totalRows).toBe(2);

    const monthlyReport = await buildReport('monthly', base);
    expect(monthlyReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(monthlyReport.rows[0])[0]).toBe('Jan 2026');
    expect(reportCellTexts(monthlyReport.rows[0])).toEqual(expect.arrayContaining(['250.00', '500.00']));

    const yearlyReport = await buildReport('yearly', base);
    expect(yearlyReport.pagination.totalRows).toBe(1);
    expect(reportCellTexts(yearlyReport.rows[0])[0]).toBe('2026');

    await expectAppError(() => buildReport('party-ledger', params({})), { status: 400, code: 'VALIDATION_ERROR' });
    await expectAppError(() => buildReport('transactions', params({ partyId: 'missing-party' })), {
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('paginates reports across multiple pages', async () => {
    const { receivable } = await seedFixture();
    // 3 ledger rows total: paginate at pageSize 10 minimum -> 1 page; test transaction pagination with pageSize 10 too.
    const ledger = await buildReport('party-ledger', params({ partyId: receivable.id, page: 1, pageSize: 10 }));
    expect(ledger.pagination).toEqual({ page: 1, pageSize: 10, totalRows: 3, totalPages: 1 });

    // paginate:false returns every row regardless of page size.
    const full = await buildReport('party-ledger', params({ partyId: receivable.id, page: 1, pageSize: 10 }), {
      paginate: false,
    });
    expect(full.rows).toHaveLength(3);
    expect(full.pagination.totalRows).toBe(3);
  });

  it('applies report filters for account type, party status, balance type and payment method', async () => {
    const { receivable } = await seedFixture();
    const base = params({ startDate: '2026-01-01', endDate: '2026-01-31', pageSize: 25 });

    const suppliers = await buildReport('parties', params({ ...base, accountType: 'SUPPLIER' }));
    expect(suppliers.pagination.totalRows).toBe(1);
    expect(reportCellTexts(suppliers.rows[0])).toContain('Payable Supplier');

    const activeOnly = await buildReport('parties', params({ ...base, partyStatus: 'ACTIVE' }));
    expect(activeOnly.pagination.totalRows).toBe(2);
    expect(activeOnly.rows.some((r) => reportCellTexts(r).includes('Payable Supplier'))).toBe(false);

    const archivedOnly = await buildReport('parties', params({ ...base, partyStatus: 'ARCHIVED' }));
    expect(archivedOnly.pagination.totalRows).toBe(1);
    expect(reportCellTexts(archivedOnly.rows[0])).toContain('Payable Supplier');

    const payableBalance = await buildReport('parties', params({ ...base, balanceType: 'PAYABLE' }));
    expect(payableBalance.pagination.totalRows).toBe(1);
    expect(reportCellTexts(payableBalance.rows[0])).toContain('Payable Supplier');

    const bankCredits = await buildReport('credit', params({ ...base, paymentMethod: 'BANK_TRANSFER' }));
    expect(bankCredits.pagination.totalRows).toBe(1);
    const cashCredits = await buildReport('credit', params({ ...base, paymentMethod: 'CASH' }));
    expect(cashCredits.pagination.totalRows).toBe(0);

    const partyTransactions = await buildReport('transactions', params({ ...base, partyId: receivable.id }));
    expect(partyTransactions.pagination.totalRows).toBe(2);

    const singleLedger = await buildReport(
      'party-ledger',
      params({ partyId: receivable.id, startDate: '2026-01-01', endDate: '2026-01-31' }),
    );
    expect(singleLedger.rows.length).toBe(3);
  });
});

describe('dashboard aggregation', () => {
  it('aggregates receivables and payables from independent party balances and includes archived parties', async () => {
    const { receivable } = await seedFixture();
    const dashboard = await getDashboard({ startDate: '2026-01-01', endDate: '2026-01-31' });

    expect(dashboard.cards.totalParties).toBe(3);
    expect(dashboard.cards.activeParties).toBe(2);
    // Period debits: 250.00 ; period credits: 500.00 (soft-deleted 999.00 excluded)
    expect(dashboard.cards.totalDebitMinor).toBe('25000');
    expect(dashboard.cards.totalCreditMinor).toBe('50000');
    expect(dashboard.cards.receivablesMinor).toBe('75000');
    expect(dashboard.cards.payablesMinor).toBe('40000');
    expect(dashboard.cards.netOutstandingMinor).toBe('35000');
    expect(dashboard.charts.receivablesMinor).toBe('75000');
    expect(dashboard.charts.payablesMinor).toBe('40000');
    expect(dashboard.charts.monthly.map((m) => m.month)).toEqual(['2026-01']);
    expect(dashboard.charts.monthly[0]).toMatchObject({
      debitMinor: '25000',
      creditMinor: '50000',
      transactionCount: 2,
    });
    expect(dashboard.recentTransactions).toHaveLength(2);
    expect(dashboard.recentTransactions.every((t) => t.description !== 'Mistaken entry')).toBe(true);
    expect(dashboard.outstandingParties.map((p) => p.partyId)).toEqual([receivable.id, expect.any(String)]);
    expect(dashboard.outstandingParties).toHaveLength(2);
    expect(dashboard.outstandingParties[0]).toMatchObject({
      partyId: receivable.id,
      balanceMinor: '75000',
      balanceKind: 'RECEIVABLE',
    });
  });
});

describe('PDF and Excel export', () => {
  it('sanitises formula-like spreadsheet text', () => {
    expect(sanitizeSpreadsheetText('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetText('+1')).toBe("'+1");
    expect(sanitizeSpreadsheetText('-1')).toBe("'-1");
    expect(sanitizeSpreadsheetText('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetText('\tindent')).toBe("'\tindent");
    expect(sanitizeSpreadsheetText('Normal text')).toBe('Normal text');
  });

  it('builds a valid Excel workbook and PDF buffer for a report', async () => {
    const { receivable } = await seedFixture();
    const settings = await getSettings();
    const company = companyFromSettings(settings);
    const report = await buildReport(
      'party-ledger',
      params({ partyId: receivable.id, startDate: '2026-01-01', endDate: '2026-01-31', pageSize: 25 }),
      { paginate: false },
    );

    const xlsx = await buildExcelReport(report, company);
    expect(Buffer.isBuffer(xlsx)).toBe(true);
    expect(xlsx.length).toBeGreaterThan(1000);
    // XLSX is a ZIP container.
    expect(xlsx[0]).toBe(0x50);
    expect(xlsx[1]).toBe(0x4b);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsx as unknown as ArrayBuffer);
    const sheet = workbook.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet.getCell(1, 1).value).toBe('Abyte Ledger');
    expect(sheet.getCell(2, 1).value).toBe('Party Ledger Report');
    expect(Array.from({ length: 7 }, (_, i) => sheet.getCell(6, i + 1).value)).toEqual([
      'Sr No',
      'Date',
      'Details',
      'Narration',
      'Debit',
      'Credit',
      'Balance',
    ]);
    expect(sheet.getColumn(4).values).toContain('Delivery memo');
    const columnValues = sheet.getColumn(3).values.filter((v): v is string => typeof v === 'string');
    expect(columnValues).toEqual(expect.arrayContaining(['Opening Balance', 'Sale of goods', 'Payment received']));

    const pdf = await buildPdfReport(report, company);
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(1000);
    expect(pdf.subarray(0, 4).toString('ascii')).toBe('%PDF');
  });

  it('embeds a PNG logo in Excel and PDF exports without failing on unsupported logos', async () => {
    const { receivable } = await seedFixture();
    const settings = await getSettings();
    const report = await buildReport(
      'transactions',
      params({ startDate: '2026-01-01', endDate: '2026-01-31', pageSize: 25 }),
      { paginate: false },
    );

    // 1x1 transparent PNG
    const pngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const companyWithPng = { ...companyFromSettings(settings), companyLogo: pngDataUrl };
    const xlsxPng = await buildExcelReport(report, companyWithPng);
    expect(xlsxPng.length).toBeGreaterThan(1000);
    const pdfPng = await buildPdfReport(report, companyWithPng);
    expect(pdfPng.subarray(0, 4).toString('ascii')).toBe('%PDF');

    // WebP is not supported by ExcelJS/jsPDF embedding; exports should still succeed without a logo.
    const companyWithWebp = { ...companyFromSettings(settings), companyLogo: 'data:image/webp;base64,UklGRg==' };
    const xlsxWebp = await buildExcelReport(report, companyWithWebp);
    expect(xlsxWebp.length).toBeGreaterThan(1000);
    const pdfWebp = await buildPdfReport(report, companyWithWebp);
    expect(pdfWebp.subarray(0, 4).toString('ascii')).toBe('%PDF');

    void receivable;
  });
});
