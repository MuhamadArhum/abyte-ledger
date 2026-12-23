import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '@/generated/prisma/client';

/**
 * Resolve the SQLite database file path.
 * DATABASE_URL may be "file:./data/abyte-ledger.db" (relative to project root)
 * or an absolute path. The resolved file always lives outside /public.
 */
export function originalPath(): string {
  const raw = process.env.DATABASE_URL?.trim() || 'file:./data/abyte-ledger.db';
  let filePath = raw.startsWith('file:') ? raw.slice('file:'.length) : raw;
  if (filePath === ':memory:') return filePath;
  // Strip query string if present (e.g. ?connection_limit=1)
  const qIndex = filePath.indexOf('?');
  if (qIndex >= 0) filePath = filePath.slice(0, qIndex);
  if (!path.isAbsolute(filePath)) filePath = path.resolve(process.cwd(), filePath);
  return filePath;
}

// One request context per authenticated company, with a cached client for each file.
const globals = globalThis as typeof globalThis & {
  ledgerScope?: AsyncLocalStorage<string>;
  ledgerClients?: Map<string, PrismaClient>;
};
export const companyScope = (globals.ledgerScope ??= new AsyncLocalStorage<string>());
const clients = (globals.ledgerClients ??= new Map<string, PrismaClient>());
export function privateDirectory() {
  return originalPath() + '.private';
}
export function companyPath(id: string) {
  if (id === 'original') return originalPath();
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('Invalid company');
  return path.join(privateDirectory(), id + '.db');
}
export function resolveDatabasePath() {
  const id = companyScope.getStore();
  if (id) return companyPath(id);
  if (process.env.NODE_ENV === 'test' || process.env.DATABASE_URL === 'file:./data/demo.db') return originalPath();
  throw new Error('Company context required');
}
function prepareDatabaseFile(dbPath: string): void {
  if (dbPath === ':memory:') return;
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath, { timeout: 5000 });
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('busy_timeout = 5000');
  } finally {
    db.close();
  }
}

export function createPrismaClient(): PrismaClient {
  const dbPath = resolveDatabasePath();
  prepareDatabaseFile(dbPath);
  // better-sqlite3 enables foreign key enforcement by default.
  // The timeout option sets SQLite's busy timeout (ms) for write contention.
  const adapter = new PrismaBetterSqlite3({
    url: dbPath === ':memory:' ? ':memory:' : `file:${dbPath}`,
    timeout: 5000,
  });
  return new PrismaClient({ adapter });
}

function getClient() {
  const key = resolveDatabasePath();
  let client = clients.get(key);
  if (!client) {
    if (companyScope.getStore() && !fs.existsSync(key)) throw new Error('Missing ledger');
    client = createPrismaClient();
    clients.set(key, client);
  }
  return client;
}
/**
 * Shared Prisma client. A Proxy is used so the client is created lazily on
 * first property access (after environment variables are loaded) and is cached
 * on globalThis during development hot reloads.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export async function disconnectPrisma(): Promise<void> {
  await Promise.all([...clients.values()].map((client) => client.$disconnect()));
  clients.clear();
}

export type DbTransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;
