import fs from 'node:fs';
import path from 'node:path';
import { expect, type Download, type Locator, type Page } from '@playwright/test';

export const BASE_URL = 'http://127.0.0.1:3100';
export const ONE_PIXEL_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2ZQAAAABJRU5ErkJggg==';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Current date in Asia/Karachi as YYYY-MM-DD. */
export function todayInKarachi(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Shift an ISO date-only string by a number of days. */
export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** e.g. "2026-12-17" -> "Dec 2026" */
export function monthShortLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${SHORT_MONTHS[(m || 1) - 1]} ${y}`;
}

export function exactText(value: string): RegExp {
  return new RegExp(`^\\s*${escapeRegExp(value)}\\s*$`);
}

export function main(page: Page): Locator {
  return page.locator('main');
}

export async function expectToast(page: Page, text: string): Promise<Locator> {
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: text }).first();
  await expect(toast).toBeVisible({ timeout: 15_000 });
  return toast;
}

export async function selectRadixOption(page: Page, trigger: Locator, optionName: string | RegExp): Promise<void> {
  await trigger.click();
  const option = page.getByRole('option', {
    name: optionName,
    exact: typeof optionName === 'string',
  });
  await expect(option).toBeVisible();
  await option.click();
  await expect(option).toBeHidden();
}

export async function selectParty(page: Page, trigger: Locator, partyName: string): Promise<void> {
  await trigger.click();
  const search = page.getByPlaceholder('Search by name, party ID or phone…');
  await expect(search).toBeVisible();
  const item = page.locator('[data-slot="command-item"]').filter({ hasText: partyName }).first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();
  await expect(search).toBeHidden();
}

function pageOf(scope: Page | Locator): Page {
  return 'page' in scope && typeof (scope as Locator).page === 'function' ? (scope as Locator).page() : (scope as Page);
}

/** A card (`[data-slot="card"]`) containing a paragraph whose exact text is `label`. */
export function cardByLabel(scope: Page | Locator, label: string): Locator {
  const page = pageOf(scope);
  return scope
    .locator('[data-slot="card"]')
    .filter({ has: page.locator('p').filter({ hasText: exactText(label) }) })
    .first();
}

export function cardByTitle(scope: Page | Locator, title: string): Locator {
  const page = pageOf(scope);
  return scope
    .locator('[data-slot="card"]')
    .filter({ has: page.locator('[data-slot="card-title"]').filter({ hasText: exactText(title) }) })
    .first();
}

/** StatCard value element (the `.tabular-nums` value container). */
export function cardValue(scope: Page | Locator, label: string): Locator {
  return cardByLabel(scope, label).locator('.tabular-nums').first();
}

export async function expectCardValue(scope: Page | Locator, label: string, expected: string | RegExp): Promise<void> {
  await expect(cardValue(scope, label)).toHaveText(expected);
}

/** Summary block inside a report card (label + value paragraphs). */
export function reportSummaryBlock(card: Locator, label: string): Locator {
  const page = pageOf(card);
  return card
    .locator('div.rounded-xl')
    .filter({ has: page.locator('p').filter({ hasText: exactText(label) }) })
    .first();
}

export async function expectReportSummary(card: Locator, label: string, expected: string | RegExp): Promise<void> {
  const block = reportSummaryBlock(card, label);
  await expect(block).toBeVisible();
  await expect(block.locator('p').nth(1)).toHaveText(expected);
}

/** Summary block inside the ledger summary section (label + balance or amount). */
export function ledgerSummaryBlock(page: Page, label: string): Locator {
  return page
    .locator('section[aria-label="Ledger summary"] div.rounded-xl')
    .filter({ has: page.locator('p').filter({ hasText: exactText(label) }) })
    .first();
}

export async function downloadTo(
  page: Page,
  trigger: Locator,
  targetPath: string,
): Promise<{ download: Download; buffer: Buffer; filename: string }> {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const [download] = await Promise.all([page.waitForEvent('download'), trigger.click()]);
  await download.saveAs(targetPath);
  return {
    download,
    buffer: fs.readFileSync(targetPath),
    filename: download.suggestedFilename(),
  };
}

export async function openPrintPopup(page: Page, trigger: Locator): Promise<Page> {
  const [popup] = await Promise.all([page.waitForEvent('popup'), trigger.click()]);
  await popup.waitForLoadState('domcontentloaded');
  return popup;
}

/** Confirm dialog helper: click confirm button by exact label. */
export async function confirmDialog(page: Page, confirmLabel: string): Promise<void> {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: confirmLabel, exact: true }).click();
}

export function backupFilePath(filename: string): string {
  return path.resolve(process.cwd(), 'backups/e2e', filename);
}
