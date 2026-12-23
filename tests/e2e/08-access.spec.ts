import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
test('independent companies and lock protection', async ({ page, browser, baseURL }) => {
  const original = await (await page.request.get('/api/backup')).json();
  const id = original.data.parties[0].id;
  const other = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const tab = await other.newPage();
  await tab.goto('/');
  await expect(tab).toHaveURL(/unlock/);
  for (const endpoint of [
    '/api/parties',
    '/api/transactions',
    '/api/ledger/' + id,
    '/api/backup?type=db',
    '/api/reports/export?type=parties&format=pdf',
    '/api/settings',
    '/api/dashboard',
    '/api/change-history',
  ]) {
    expect((await other.request.get(endpoint)).status()).toBe(401);
  }
  for (const path of ['/print/reports?type=parties', '/ledger/' + id, '/settings']) {
    await tab.goto(path);
    await expect(tab).toHaveURL(/unlock/);
    await expect(tab.locator('body')).not.toContainText(original.data.parties[0].name);
  }
  await tab.getByLabel('Company name').fill('Test workspace');
  await tab.getByLabel('Password', { exact: true }).fill('incorrect-test-password');
  await tab.locator('form button').click();
  await expect(tab.locator('form').getByRole('alert')).toContainText('Incorrect');
  await tab.getByText('New company', { exact: true }).click();
  await tab.getByLabel('Company name').fill('Second business');
  await tab.getByLabel('Password', { exact: true }).fill('different-test-password');
  await tab.getByLabel('Confirm password').fill('different-test-password');
  await tab.locator('form button').click();
  await expect(tab.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 45000 });
  const snapshot = await (await other.request.get('/api/backup')).json();
  expect(snapshot.data.parties).toHaveLength(0);
  expect(snapshot.data.transactions).toHaveLength(0);
  expect(snapshot.data.settings.companyName).toBe('Second business');
  expect((await other.request.get('/api/parties/' + id)).status()).toBe(404);
  expect((await other.request.get('/api/ledger/' + id)).status()).toBe(404);
  await tab.goto('/parties/new');
  await tab.locator('#party-name').fill('Private second party');
  await tab.locator('#party-name').press('Enter');
  await expect(tab.locator('#txn-description')).toBeVisible();
  const [first, second] = await Promise.all([page.request.get('/api/backup'), other.request.get('/api/backup')]);
  expect((await first.json()).data.parties).toEqual(original.data.parties);
  expect((await second.json()).data.parties.map((p: { name: string }) => p.name)).toEqual(['Private second party']);
  const old = await other.cookies();
  await tab.getByRole('button', { name: 'Lock company' }).click();
  await expect(tab).toHaveURL(/unlock/);
  await other.addCookies(old);
  expect((await other.request.get('/api/backup')).status()).toBe(401);
  await tab.getByLabel('Company name').fill('Second business');
  await tab.getByLabel('Password', { exact: true }).fill('different-test-password');
  await tab.locator('form button').click();
  await expect(tab.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const cookie = (await other.cookies()).find((c) => c.name === 'abyte_company')!;
  const db = new Database('data/test-e2e.db.private/access.sqlite', { fileMustExist: true });
  try {
    db.prepare('UPDATE Session SET expires=0 WHERE digest=?').run(
      createHash('sha256').update(cookie.value).digest('hex'),
    );
  } finally {
    db.close();
  }
  expect((await other.request.get('/api/backup')).status()).toBe(401);
  await tab.reload();
  await expect(tab).toHaveURL(/unlock/);
  await other.close();
});
