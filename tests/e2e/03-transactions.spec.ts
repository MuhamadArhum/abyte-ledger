import { test, expect } from '@playwright/test';
import {
  confirmDialog,
  expectCardValue,
  expectToast,
  main,
  selectParty,
  selectRadixOption,
  todayInKarachi,
} from './helpers';

test.describe('Transactions lifecycle', () => {
  test('create Bilal Suppliers and record, delete and restore debit/credit entries', async ({ page }) => {
    const today = todayInKarachi();

    // Create supplier Bilal Suppliers with a credit opening balance.
    await page.goto('/parties/new');
    await page.getByRole('button', { name: /More details & opening balance/ }).click();
    await page.locator('#party-name').fill('Bilal Suppliers');
    await selectRadixOption(page, page.locator('#party-account-type'), 'Supplier');
    await page.locator('#party-opening-balance').fill('400');
    await selectRadixOption(page, page.locator('#party-opening-type'), /Credit \(Payable/);
    await page.locator('#party-opening-date').fill(today);
    await page.getByRole('button', { name: 'Save Party', exact: true }).click();
    await expectToast(page, 'Party PTY-000003 created successfully.');
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Bilal Suppliers', exact: true })).toBeVisible();
    await expectCardValue(
      page.locator('section[aria-label="Party balance summary"]'),
      'Current Balance',
      /400\.00\s*Cr/,
    );

    // Resolve party detail URLs via the parties list.
    await page.goto('/parties');
    await main(page).getByRole('link', { name: 'Ali Traders', exact: true }).click();
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]{36}$/);
    const aliUrl = page.url();
    await page.goto('/parties');
    await main(page).getByRole('link', { name: 'Bilal Suppliers', exact: true }).click();
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]{36}$/);
    const bilalUrl = page.url();

    // Record a debit entry for Ali Traders.
    await page.goto('/transactions/new?type=DEBIT');
    await page.getByRole('button', { name: 'More details' }).click();
    await expect(page.locator('[data-testid="txn-type-DEBIT"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#txn-date')).toHaveValue(today);
    await selectParty(page, page.locator('#txn-party'), 'Ali Traders');
    await page.locator('#txn-amount').fill('250.50');
    await page.locator('#txn-description').fill('Sale of goods');
    await page.locator('#txn-reference').fill('INV-1001');
    await selectRadixOption(page, page.locator('#txn-method'), 'Cash');
    await page.locator('#txn-notes').fill('First sale');
    await page.getByRole('button', { name: 'Save Debit Entry', exact: true }).click();

    await expectToast(page, 'Debit transaction TRX-000001 recorded successfully.');
    await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Transaction TRX-000001', exact: true })).toBeVisible();
    await expect(main(page)).toContainText('Rs. 250.50');
    await expect(main(page)).toContainText('Cash');
    await expect(main(page)).toContainText('INV-1001');
    await expect(main(page)).toContainText('First sale');

    // Record a credit entry for Ali Traders.
    await page.goto('/transactions/new?type=CREDIT');
    await page.getByRole('button', { name: 'More details' }).click();
    await expect(page.locator('[data-testid="txn-type-CREDIT"]')).toHaveAttribute('aria-checked', 'true');
    await selectParty(page, page.locator('#txn-party'), 'Ali Traders');
    await page.locator('#txn-amount').fill('100.00');
    await page.locator('#txn-description').fill('Payment received');
    await selectRadixOption(page, page.locator('#txn-method'), 'Bank Transfer');
    await page.getByRole('button', { name: 'Save Credit Entry', exact: true }).click();

    await expectToast(page, 'Credit transaction TRX-000002 recorded successfully.');
    await expect(page).toHaveURL(/\/transactions\/[0-9a-f-]{36}$/);
    const txn2Url = page.url();
    await expect(page.getByRole('heading', { level: 1, name: 'Transaction TRX-000002', exact: true })).toBeVisible();

    // Soft-delete the credit transaction from its detail page.
    await main(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete TRX-000002?');
    await confirmDialog(page, 'Delete Transaction');
    await expectToast(page, 'Transaction TRX-000002 deleted. It is excluded from all balances and reports.');
    await expect(page.getByRole('alert').filter({ hasText: 'This transaction is deleted' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);

    // Deleted entry is excluded from the party balance.
    await page.goto(aliUrl);
    await expectCardValue(
      page.locator('section[aria-label="Party balance summary"]'),
      'Current Balance',
      /1,250\.50\s*Dr/,
    );

    // Active view shows only TRX-000001; Deleted view shows only TRX-000002.
    await page.goto('/transactions');
    await expect(main(page).getByRole('link', { name: 'TRX-000001', exact: true })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'TRX-000002', exact: true })).toHaveCount(0);

    await main(page).getByRole('tab', { name: 'Deleted', exact: true }).click();
    await expect(page).toHaveURL(/[?&]view=deleted/);
    await expect(main(page).getByRole('link', { name: 'TRX-000002', exact: true })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'TRX-000001', exact: true })).toHaveCount(0);

    // Restore the deleted transaction from its detail page.
    await main(page).getByRole('link', { name: 'TRX-000002', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${txn2Url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Transaction TRX-000002', exact: true })).toBeVisible();
    await main(page).getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Restore TRX-000002?');
    await confirmDialog(page, 'Restore Transaction');
    await expectToast(page, 'Transaction TRX-000002 restored.');
    await expect(page.getByRole('alert').filter({ hasText: 'This transaction is deleted' })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Edit', exact: true })).toBeVisible();

    // Restored entry is included again; both party balances are correct.
    await page.goto(aliUrl);
    await expectCardValue(
      page.locator('section[aria-label="Party balance summary"]'),
      'Current Balance',
      /1,150\.50\s*Dr/,
    );
    await page.goto(bilalUrl);
    await expectCardValue(
      page.locator('section[aria-label="Party balance summary"]'),
      'Current Balance',
      /400\.00\s*Cr/,
    );
  });
});
