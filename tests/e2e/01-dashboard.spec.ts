import { test, expect } from '@playwright/test';
import { cardByTitle, expectCardValue } from './helpers';

test.describe('Dashboard (empty database)', () => {
  test('shows zero figures, empty states, quick actions and navigation', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true })).toBeVisible();

    const summary = page.locator('section[aria-label="Financial summary"]');
    await expect(summary.locator('[data-slot="card"]')).toHaveCount(9);

    await expectCardValue(summary, 'Total Parties', '0');
    await expectCardValue(summary, 'Active Parties', '0');
    await expectCardValue(summary, 'Total Debit', 'Rs. 0.00');
    await expectCardValue(summary, 'Total Credit', 'Rs. 0.00');
    await expectCardValue(summary, 'Total Receivables', 'Rs. 0.00');
    await expectCardValue(summary, 'Total Payables', 'Rs. 0.00');
    await expectCardValue(summary, 'Net Outstanding Balance', /Rs\. 0\.00\s*Settled/);
    await expectCardValue(summary, "Today's Debit", 'Rs. 0.00');
    await expectCardValue(summary, "Today's Credit", 'Rs. 0.00');

    await expect(
      page.getByRole('heading', { level: 3, name: 'Start by adding your first party', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'No transactions yet', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'No outstanding balances', exact: true })).toHaveCount(2);

    const quickActions = cardByTitle(page, 'Quick Actions');
    await expect(quickActions.getByRole('link', { name: /Add New Party/ })).toHaveAttribute('href', '/parties/new');
    await expect(quickActions.getByRole('link', { name: /Add Debit Entry/ })).toHaveAttribute(
      'href',
      '/transactions/new?type=DEBIT',
    );
    await expect(quickActions.getByRole('link', { name: /Add Credit Entry/ })).toHaveAttribute(
      'href',
      '/transactions/new?type=CREDIT',
    );
    await expect(quickActions.getByRole('link', { name: /View Party Ledger/ })).toHaveAttribute('href', '/ledger');
    await expect(quickActions.getByRole('link', { name: /View Reports/ })).toHaveAttribute('href', '/reports');

    const nav = page.locator('nav[aria-label="Main navigation"]');
    const expectedLinks: Array<[string, string]> = [
      ['Dashboard', '/'],
      ['All Parties', '/parties'],
      ['Add Party', '/parties/new'],
      ['All Transactions', '/transactions'],
      ['Add Debit', '/transactions/new?type=DEBIT'],
      ['Add Credit', '/transactions/new?type=CREDIT'],
      ['Party Ledger', '/ledger'],
      ['Reports', '/reports'],
      ['Settings', '/settings'],
    ];
    for (const [name, href] of expectedLinks) {
      await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
  });
});
