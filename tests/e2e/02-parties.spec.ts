import { test, expect } from '@playwright/test';
import { confirmDialog, escapeRegExp, expectCardValue, expectToast, main, todayInKarachi } from './helpers';

test.describe('Parties lifecycle', () => {
  test('create, search, edit, archive/restore and delete parties', async ({ page }) => {
    const today = todayInKarachi();

    // Create Ali Traders with a debit opening balance.
    await page.goto('/parties/new');
    await page.getByRole('button', { name: /More details & opening balance/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Add New Party', exact: true })).toBeVisible();
    await page.locator('#party-name').fill('Ali Traders');
    await expect(page.locator('#party-account-type')).toContainText('Customer');
    await page.locator('#party-phone').fill('+92 300 1234567');
    await page.locator('#party-email').fill('ali@example.com');
    await page.locator('#party-address').fill('Shop 12, Main Bazaar, Lahore');
    await page.locator('#party-notes').fill('Regular customer');
    await page.locator('#party-opening-balance').fill('1000');
    await expect(page.locator('#party-opening-type')).toContainText('Debit');
    await page.locator('#party-opening-date').fill(today);
    await page.getByRole('button', { name: 'Save Party', exact: true }).click();

    await expectToast(page, 'Party PTY-000001 created successfully.');
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]{36}$/);
    const aliUrl = page.url();
    await expect(page.getByRole('heading', { level: 1, name: 'Ali Traders', exact: true })).toBeVisible();
    const balanceSummary = page.locator('section[aria-label="Party balance summary"]');
    await expectCardValue(balanceSummary, 'Current Balance', /1,000\.00\s*Dr/);
    await expect(main(page)).toContainText('+92 300 1234567');
    await expect(main(page)).toContainText('ali@example.com');
    await expect(main(page)).toContainText('Shop 12, Main Bazaar, Lahore');
    await expect(main(page)).toContainText('Regular customer');

    // Search filters on the parties list and Clear Filters restores the list.
    await page.goto('/parties');
    await page.getByLabel('Search parties').fill('zzz-no-match');
    await expect(page).toHaveURL(/[?&]q=zzz-no-match/);
    await expect(
      page.getByRole('heading', { level: 3, name: 'No parties match your filters', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Clear Filters', exact: true }).click();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(main(page).getByRole('link', { name: 'Ali Traders', exact: true })).toBeVisible();

    // Edit the party.
    await page.goto(aliUrl);
    await main(page).getByRole('link', { name: 'Edit', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Edit Ali Traders', exact: true })).toBeVisible();
    await page.locator('#party-phone').fill('+92 300 7654321');
    await page.getByRole('button', { name: 'Update Party', exact: true }).click();
    await expectToast(page, 'Party PTY-000001 updated successfully.');
    await expect(page).toHaveURL(new RegExp(`${escapeRegExp(aliUrl)}$`));
    await expect(main(page)).toContainText('+92 300 7654321');

    // Archive then restore.
    await main(page).getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Archive Ali Traders?');
    await confirmDialog(page, 'Archive Party');
    await expectToast(page, 'Party PTY-000001 archived. History and balances are preserved.');
    await expect(page.getByRole('alert').filter({ hasText: 'This party is archived' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: 'Add Debit', exact: true })).toHaveCount(0);

    await main(page).getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Restore Ali Traders?');
    await confirmDialog(page, 'Restore Party');
    await expectToast(page, 'Party PTY-000001 restored to active.');
    await expect(page.getByRole('alert').filter({ hasText: 'This party is archived' })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Add Debit', exact: true })).toBeVisible();

    // Create a zero-opening party and delete it.
    await page.goto('/parties/new');
    await page.getByRole('button', { name: /More details & opening balance/ }).click();
    await page.locator('#party-name').fill('Delete Me Party');
    await page.getByRole('button', { name: 'Save Party', exact: true }).click();
    await expectToast(page, 'Party PTY-000002 created successfully.');
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Delete Me Party', exact: true })).toBeVisible();

    await main(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Delete Delete Me Party?');
    await confirmDialog(page, 'Delete Party');
    await expectToast(page, 'Party PTY-000002 deleted.');
    await expect(page).toHaveURL(/\/parties$/);
    await expect(main(page).getByText('Delete Me Party', { exact: true })).toHaveCount(0);
    await expect(main(page).getByRole('link', { name: 'Ali Traders', exact: true })).toBeVisible();
  });
});
