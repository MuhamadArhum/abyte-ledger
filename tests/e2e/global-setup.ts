import fs from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, request } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:3100';

export default async function globalSetup(): Promise<() => void> {
  const probe = await fetch(BASE_URL, { signal: AbortSignal.timeout(2000) }).catch(() => null);
  if (probe) throw new Error('Port 3100 is already occupied');
  execFileSync(process.execPath, ['tests/e2e/start-server.mjs'], { stdio: 'inherit' });
  async function launch() {
    const server = spawn(
      process.execPath,
      [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '3100'],
      {
        env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: 'file:./data/test-e2e.db' },
        stdio: 'inherit',
        windowsHide: true,
      },
    );
    const stop = () => {
      server.kill();
    };
    process.once('exit', stop);
    for (let i = 0; i < 80; i++) {
      if (server.exitCode !== null) throw new Error('Next failed to start');
      if (await fetch(BASE_URL + '/api/health').catch(() => null)) break;
      await delay(250);
    }
    return server;
  }
  const server = await launch();
  const context = await request.newContext({ baseURL: BASE_URL });
  let cookie = '';
  try {
    const healthResponse = await context.get('/api/health');
    expect(healthResponse.ok()).toBeTruthy();
    const health = (await healthResponse.json()) as {
      success: boolean;
      data: { status: string; journalMode: string };
    };
    expect(health.success).toBe(true);
    expect(health.data.status).toBe('ok');
    expect(health.data.journalMode).toBe('WAL');

    expect((await context.get('/api/database-info')).status()).toBe(401);
    await context.get('/unlock');
    const code = fs.readFileSync('data/test-e2e.db.private/setup-code.txt', 'utf8');
    const opened = await context.post('/api/access', {
      headers: { Origin: BASE_URL },
      data: { action: 'setup', name: 'Test workspace', password: 'isolated-test-password', code },
    });
    expect(opened.status()).toBe(200);
    const state = await context.storageState({ path: 'data/test-e2e.db.private/browser.json' });
    cookie = state.cookies.map((c) => c.name + '=' + c.value).join('; ');
    const infoResponse = await context.get('/api/database-info');
    expect(infoResponse.ok()).toBeTruthy();
    const info = (await infoResponse.json()) as {
      success: boolean;
      data: {
        fileName: string;
        counts: { parties: number; transactions: number; changeHistory: number };
      };
    };
    expect(info.success).toBe(true);
    expect(info.data.fileName).toBe('test-e2e.db');
    expect(info.data.counts.parties).toBe(0);
    expect(info.data.counts.transactions).toBe(0);
    expect(info.data.counts.changeHistory).toBe(0);
  } catch (error) {
    server.kill();
    throw error;
  } finally {
    await context.dispose();
  }
  return async () => {
    async function state() {
      const response = await fetch(BASE_URL + '/api/backup?type=json', { headers: { cookie } });
      expect(response.ok).toBe(true);
      return (await response.json()).data;
    }
    const before = await state().finally(async () => {
      await new Promise<void>((resolve) => {
        server.once('exit', () => resolve());
        if (!server.kill()) resolve();
      });
    });
    const restarted = await launch();
    try {
      const after = await state();
      expect(after.transactions).toEqual(before.transactions);
      expect(after.parties).toEqual(before.parties);
      expect(after.sequences).toEqual(before.sequences);
      console.log('Restart verified on isolated SQLite database');
    } finally {
      restarted.kill();
    }
  };
}
