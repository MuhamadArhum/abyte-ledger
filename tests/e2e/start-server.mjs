import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Prepare a fresh database before starting the isolated Next process.
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

const databaseUrl = 'file:./data/test-e2e.db';
const dbFile = path.resolve(root, 'data', 'test-e2e.db');
const backupDir = path.resolve(root, 'backups/e2e');
const baselineFile = path.join(os.tmpdir(), 'abyte-ledger-e2e-backup-baseline.json');

// The test catalog contains credentials that belong only to this test run.
if (fs.existsSync(dbFile + '.private')) fs.renameSync(dbFile + '.private', dbFile + '.private-' + crypto.randomUUID());
for (const suffix of ['', '-wal', '-shm', '-journal']) {
  fs.rmSync(`${dbFile}${suffix}`, { force: true });
}
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
fs.mkdirSync(backupDir, { recursive: true });

const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  NEXT_TELEMETRY_DISABLED: '1',
};
delete env.NODE_ENV;

// Apply migrations to the fresh E2E database.
const prismaCli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: root,
  env,
  stdio: 'inherit',
});

// Record pre-existing backup file names so teardown only removes E2E artifacts.
try {
  fs.writeFileSync(baselineFile, JSON.stringify(fs.readdirSync(backupDir)), 'utf8');
} catch {
  fs.writeFileSync(baselineFile, JSON.stringify([]), 'utf8');
}
