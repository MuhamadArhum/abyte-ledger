import { test, expect } from '@playwright/test';
import { cardByTitle, expectCardValue } from './helpers';

test.describe('Dashboard with data', () => {
  test('shows live figures, recent transactions, outstanding parties and date presets', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true })).toBeVisible();

    const summary = page.locator('section[aria-label="Financial summary"]');
    await expectCardValue(summary, 'Total Parties', '2');
    await expectCardValue(summary, 'Active Parties', '2');
    await expectCardValue(summary, 'Total Debit', 'Rs. 250.50');
    await expectCardValue(summary, 'Total Credit', 'Rs. 100.00');
    await expectCardValue(summary, 'Total Receivables', 'Rs. 1,150.50');
    await expectCardValue(summary, 'Total Payables', 'Rs. 400.00');
    await expectCardValue(summary, 'Net Outstanding Balance', /Rs\. 750\.50\s*Net Receivable/);
    await expectCardValue(summary, "Today's Debit", 'Rs. 250.50');
    await expectCardValue(summary, "Today's Credit", 'Rs. 100.00');

    const recent = cardByTitle(page, 'Recent Transactions');
    await expect(recent).toContainText('TRX-000001');
    await expect(recent).toContainText('TRX-000002');
    await expect(recent).toContainText('Sale of goods');
    await expect(recent).toContainText('Payment received');

    const outstanding = cardByTitle(page, 'Outstanding Parties');
    await expect(outstanding).toContainText('Ali Traders');
    await expect(outstanding).toContainText(/1,150\.50\s*Dr/);
    await expect(outstanding).toContainText('Bilal Suppliers');
    await expect(outstanding).toContainText(/400\.00\s*Cr/);

    const rangeGroup = page.getByRole('group', { name: 'Dashboard date range' });

    await rangeGroup.getByRole('button', { name: 'Last Month', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=last_month/);
    await expectCardValue(summary, 'Total Debit', 'Rs. 0.00');
    await expectCardValue(summary, 'Total Credit', 'Rs. 0.00');
    await expectCardValue(summary, "Today's Debit", 'Rs. 250.50');
    await expectCardValue(summary, "Today's Credit", 'Rs. 100.00');

    await rangeGroup.getByRole('button', { name: 'Today', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=today/);
    await expectCardValue(summary, 'Total Debit', 'Rs. 250.50');
    await expectCardValue(summary, 'Total Credit', 'Rs. 100.00');

    await rangeGroup.getByRole('button', { name: 'This Month', exact: true }).click();
    await expect(page).toHaveURL(/[?&]preset=this_month/);
    await expectCardValue(summary, 'Total Debit', 'Rs. 250.50');
    await expectCardValue(summary, 'Total Credit', 'Rs. 100.00');
  });
});
