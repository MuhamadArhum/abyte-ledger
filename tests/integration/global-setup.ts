import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Prepare a fresh, isolated SQLite database for integration tests.
 * The test database lives at data/test-integration.db and is never the
 * development database (data/abyte-ledger.db).
 */
export default function setup(): void {
  const root = process.cwd();
  const dbFile = path.resolve(root, 'data', 'test-integration.db');
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });

  const prismaCli = path.resolve(root, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: 'file:./data/test-integration.db',
      NODE_ENV: 'test',
    },
    stdio: 'pipe',
  });
}
