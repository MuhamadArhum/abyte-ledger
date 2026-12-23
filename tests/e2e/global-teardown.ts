import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const baselineFile = path.join(os.tmpdir(), 'abyte-ledger-e2e-backup-baseline.json');

export default async function globalTeardown(): Promise<void> {
  let baseline: string[] = [];
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    if (Array.isArray(parsed)) baseline = parsed.filter((v): v is string => typeof v === 'string');
  } catch {
    return;
  }

  const backupDir = path.resolve(process.cwd(), 'backups/e2e');
  const known = new Set(baseline);
  try {
    for (const name of fs.readdirSync(backupDir)) {
      if (!known.has(name)) {
        fs.rmSync(path.join(backupDir, name), { force: true });
      }
    }
  } finally {
    fs.rmSync(baselineFile, { force: true });
  }
}
