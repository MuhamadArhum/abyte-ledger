import ExcelJS from 'exceljs';
import { test, expect } from '@playwright/test';
import { downloadTo } from './helpers';

test('report downloads, settings, SQLite and JSON recovery', async ({ page }, info) => {
  await page.goto('/reports');
  await page.getByRole('button', { name: 'Generate Report' }).click();
  for (const [label, signature] of [
    ['PDF', '%PDF'],
    ['Excel', 'PK'],
  ]) {
    const file = await downloadTo(page, page.getByRole('link', { name: 'Export ' + label }), info.outputPath(label));
    expect(file.buffer.subarray(0, signature.length).toString()).toBe(signature);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(info.outputPath('Excel'));
  const sheet = workbook.worksheets[0];
  expect(sheet.autoFilter).toBeTruthy();
  expect(sheet.views[0].state).toBe('frozen');
  const values: ExcelJS.CellValue[] = [];
  sheet.eachRow((row) => row.eachCell((cell) => values.push(cell.value)));
  expect(values).toContain(250.5);
  expect(values).toContain(100);
  expect(values.some((value) => value instanceof Date)).toBeTruthy();
  await page.goto('/settings');
  const dataTab = page.getByRole('tab', { name: 'Data & Backup' });
  await dataTab.click();
  const json = await downloadTo(page, page.locator('a[href="/api/backup?type=json"]'), info.outputPath('backup.json'));
  const db = await downloadTo(page, page.locator('a[href="/api/backup?type=db"]'), info.outputPath('snapshot.db'));
  expect(db.buffer.subarray(0, 15).toString()).toBe('SQLite format 3');
  await page.getByRole('tab', { name: 'Company & Logo' }).click();
  const company = page.locator('#company-name');
  await company.fill('Temporary company');
  await page.getByRole('button', { name: 'Save Company Info' }).click();
  await expect(page.getByText('Company information saved.').first()).toBeVisible();
  await dataTab.click();
  await page.locator('#backup-file-input').setInputFiles(info.outputPath('backup.json'));
  await page.getByRole('button', { name: 'Restore This Backup' }).click();
  await page.getByRole('button', { name: 'Replace All Data' }).click();
  await expect(page.getByText('Backup restored successfully', { exact: true })).toBeVisible();
  await page.reload();
  await expect(company).toHaveValue(JSON.parse(json.buffer.toString()).data.settings.companyName);
});

test('phone viewport keeps tables inside the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ['/', '/parties', '/transactions', '/transactions/new', '/ledger', '/reports', '/settings']) {
    await page.goto(route);
    await expect(page.locator('main h1').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(375);
  }
});

test('editing a debit updates the ledger', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('link', { name: 'TRX-000001', exact: true }).click();
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await page.locator('#txn-amount').fill('300.50');
  await page.getByRole('button', { name: 'Update Transaction' }).click();
  await expect(page.getByText('Transaction TRX-000001 updated successfully.').first()).toBeVisible();
  await page.goto('/ledger');
  await page
    .locator('main')
    .getByRole('link', { name: /Ali Traders/ })
    .click();
  await expect(page.locator('section[aria-label="Ledger summary"]')).toContainText('1,200.50');
});
