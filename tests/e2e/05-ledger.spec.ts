import { test, expect } from '@playwright/test';
import { downloadTo, ledgerSummaryBlock, main, openPrintPopup, shiftIsoDate, todayInKarachi } from './helpers';

test.describe('Party Ledger', () => {
  test('shows summary, running rows, search, date presets, exports and print', async ({ page }, testInfo) => {
    const today = todayInKarachi();
    const yesterday = shiftIsoDate(today, -1);

    await page.goto('/ledger');
    await expect(page.getByRole('heading', { level: 1, name: 'Party Ledger', exact: true })).toBeVisible();
    await main(page)
      .getByRole('link', { name: /Ali Traders/ })
      .click();
    await expect(page).toHaveURL(/\/ledger\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Party Ledger', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Ali Traders', exact: true })).toBeVisible();

    // Summary cards.
    await expect(ledgerSummaryBlock(page, 'Opening Balance')).toContainText(/1,000\.00\s*Dr/);
    await expect(ledgerSummaryBlock(page, 'Total Debit')).toContainText('Rs. 250.50');
    await expect(ledgerSummaryBlock(page, 'Total Credit')).toContainText('Rs. 100.00');
    await expect(ledgerSummaryBlock(page, 'Closing Balance')).toContainText(/1,150\.50\s*Dr/);

    // Statement rows: opening balance first, then both transactions.
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Opening Balance');
    await expect(rows.nth(0)).toContainText(/1,000\.00\s*Dr/);
    await expect(rows.nth(1)).toContainText('TRX-000001');
    await expect(rows.nth(1)).toContainText('Sale of goods');
    await expect(rows.nth(1)).toContainText('Ref: INV-1001');
    await expect(rows.nth(1)).toContainText('Cash');
    await expect(rows.nth(1)).toContainText('250.50');
    await expect(rows.nth(1)).toContainText(/1,250\.50\s*Dr/);
    await expect(rows.nth(2)).toContainText('TRX-000002');
    await expect(rows.nth(2)).toContainText('Payment received');
    await expect(rows.nth(2)).toContainText('Bank Transfer');
    await expect(rows.nth(2)).toContainText('100.00');
    await expect(rows.nth(2)).toContainText(/1,150\.50\s*Dr/);

    // Search filters rows but leaves official totals unchanged.
    const search = page.getByLabel('Search ledger rows');
    await search.fill('Payment');
    await expect(page).toHaveURL(/[?&]q=Payment(?:&|$)/);
    await expect(rows).toHaveCount(1);
    await expect(rows.nth(0)).toContainText('Payment received');
    await expect(page.getByText(/is applied to the rows below/)).toBeVisible();
    await expect(ledgerSummaryBlock(page, 'Opening Balance')).toContainText(/1,000\.00\s*Dr/);
    await expect(ledgerSummaryBlock(page, 'Total Debit')).toContainText('Rs. 250.50');
    await expect(ledgerSummaryBlock(page, 'Total Credit')).toContainText('Rs. 100.00');
    await expect(ledgerSummaryBlock(page, 'Closing Balance')).toContainText(/1,150\.50\s*Dr/);

    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(rows).toHaveCount(3);

    // Presets.
    const presets = page.getByRole('group', { name: 'Ledger date range' });
    await presets.getByRole('button', { name: 'Last Month', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=last_month/);
    await expect(page.getByText('No ledger entries for this period', { exact: true })).toBeVisible();

    await presets.getByRole('button', { name: 'Today', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=today/);
    await expect(rows).toHaveCount(3);

    // Custom range validation.
    await presets.getByRole('button', { name: 'Custom Range', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=custom/);
    const startInput = page.locator('#ledger-start');
    const endInput = page.locator('#ledger-end');
    await expect(startInput).toBeVisible();
    await startInput.fill(today);
    await endInput.fill(yesterday);
    await page.getByRole('button', { name: 'Apply Range', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'End date cannot be before start date.' })).toBeVisible();

    await endInput.fill(today);
    await page.getByRole('button', { name: 'Apply Range', exact: true }).click();
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('preset') === 'custom' &&
        url.searchParams.get('startDate') === today &&
        url.searchParams.get('endDate') === today,
    );
    await expect(rows).toHaveCount(3);

    // PDF export.
    const pdf = await downloadTo(
      page,
      page.getByRole('link', { name: 'Export PDF', exact: true }),
      testInfo.outputPath('Ali-Ledger.pdf'),
    );
    expect(pdf.filename).toBe('Party-Ledger-PTY-000001.pdf');
    expect(pdf.buffer.subarray(0, 4).toString('latin1')).toBe('%PDF');

    // Excel export.
    const excel = await downloadTo(
      page,
      page.getByRole('link', { name: 'Export Excel', exact: true }),
      testInfo.outputPath('Ali-Ledger.xlsx'),
    );
    expect(excel.filename).toBe('Party-Ledger-PTY-000001.xlsx');
    expect(excel.buffer.subarray(0, 2).toString('latin1')).toBe('PK');

    // Print statement popup.
    const popup = await openPrintPopup(page, page.getByRole('link', { name: 'Print Statement', exact: true }));
    await expect(popup).toHaveURL(/\/print\/reports\?.*autoprint=1/);
    await expect(popup.getByRole('heading', { level: 2, name: 'Party Ledger Report', exact: true })).toBeVisible();
    await expect(popup.locator('body')).toContainText('TRX-000001');
    await expect(popup.locator('body')).toContainText('TRX-000002');
    await popup.close();
  });
});
