import { test, expect } from '@playwright/test';
test('name only and repeated ledger rows', async ({ page }) => {
  await page.goto('/parties/new');
  await expect(page.locator('main input')).toHaveCount(1);
  await page.locator('#party-name').fill('Quick party');
  await page.locator('#party-name').press('Enter');
  await expect(page).toHaveURL(/\/ledger\//);
  const form = page.getByRole('form', { name: 'Quick entry' });
  for (const [side, value, total] of [
    ['Debit', '120.50', '120.50'],
    ['Credit', '20', '100.50'],
  ]) {
    await form.getByLabel('Details').fill('Quick ' + side);
    await form.getByLabel('Narration').fill('Memo ' + side);
    const amount = form.getByLabel(side, { exact: true });
    await amount.fill(value);
    await amount.press('Enter');
    await expect(form.getByLabel('Details')).toHaveValue('');
    await expect(form).toContainText(total);
    await expect(page.locator('thead th')).toHaveText([
      'Sr No',
      'Date',
      'Details',
      'Narration',
      'Debit',
      'Credit',
      'Balance',
    ]);
    await expect(page.locator('tbody tr').last().locator('td').nth(3)).toHaveText('Memo ' + side);
    await expect(page.locator('tbody')).toContainText('Quick ' + side);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
