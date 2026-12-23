import fs from 'node:fs';
import path from 'node:path';
import type { PrismaClient } from '@/generated/prisma/client';
import { resolveDatabasePath } from '@/lib/prisma';

export const SQLITE_PRAGMAS = {
  journalMode: 'WAL',
  foreignKeys: true,
  busyTimeoutMs: 5000,
  synchronous: 'NORMAL',
} as const;

export type PragmasReport = {
  journalMode: string;
  foreignKeys: boolean;
  busyTimeoutMs: number;
  synchronous: string;
};

function firstValue<T>(rows: unknown[], key: string): T | undefined {
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row) return undefined;
  return row[key] as T;
}

/** Read current connection pragmas (used by health checks and diagnostics). */
export async function readPragmas(client: PrismaClient): Promise<PragmasReport> {
  const journal = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA journal_mode');
  const fk = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA foreign_keys');
  const busy = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA busy_timeout');
  const sync = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA synchronous');
  const syncValue = Number(firstValue<number>(sync, 'synchronous') ?? 0);
  const syncName = syncValue === 0 ? 'OFF' : syncValue === 1 ? 'NORMAL' : syncValue === 2 ? 'FULL' : String(syncValue);
  return {
    journalMode: String(firstValue<string>(journal, 'journal_mode') ?? 'unknown').toUpperCase(),
    foreignKeys: Number(firstValue<number>(fk, 'foreign_keys') ?? 0) === 1,
    busyTimeoutMs: Number(firstValue<number>(busy, 'timeout') ?? 0),
    synchronous: syncName,
  };
}

/** Run SQLite integrity checks. Returns ok=true only when both checks pass. */
export async function checkDatabaseIntegrity(
  client: Pick<PrismaClient, '$queryRawUnsafe'>,
): Promise<{ ok: boolean; integrity: string[]; foreignKeyViolations: number }> {
  const integrityRows = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA integrity_check');
  const integrity = integrityRows.map((r) => String(Object.values(r)[0] ?? ''));
  const fkRows = await client.$queryRawUnsafe<Array<Record<string, unknown>>>('PRAGMA foreign_key_check');
  return {
    ok: integrity.length === 1 && integrity[0].toLowerCase() === 'ok' && fkRows.length === 0,
    integrity,
    foreignKeyViolations: fkRows.length,
  };
}

/** Escape a filesystem path for use inside a single-quoted SQLite string literal. */
function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Create a transactionally consistent SQLite snapshot using `VACUUM INTO`.
 * Unlike copying the database file, this captures committed WAL content and
 * is safe while the application is running. The target file must not exist.
 */
export async function createSqliteSnapshot(client: PrismaClient, targetPath: string): Promise<void> {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (fs.existsSync(targetPath)) {
    throw new Error('Snapshot target already exists');
  }
  const sqlPath = targetPath.replace(/\\/g, '/');
  await client.$executeRawUnsafe(`VACUUM INTO ${sqlString(sqlPath)}`);
  if (!fs.existsSync(targetPath)) {
    throw new Error('Snapshot was not created');
  }
}

export function getDatabaseFileSize(dbPath = resolveDatabasePath()): {
  mainBytes: number;
  walBytes: number;
  shmBytes: number;
  totalBytes: number;
} {
  const sizeOf = (file: string) => {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  };
  const mainBytes = sizeOf(dbPath);
  const walBytes = sizeOf(`${dbPath}-wal`);
  const shmBytes = sizeOf(`${dbPath}-shm`);
  return { mainBytes, walBytes, shmBytes, totalBytes: mainBytes + walBytes + shmBytes };
}
