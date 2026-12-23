import { randomUUID, randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { companyScope, companyPath, privateDirectory, originalPath, prisma } from './prisma';
import { AppError, badRequest } from './errors';

export const cookieName = 'abyte_company';
const directory = privateDirectory;
const setupPath = () => path.join(directory(), 'setup-code.txt');
const digest = (v: string) => createHash('sha256').update(v).digest('hex');
const token = () => randomBytes(32).toString('hex');
type Company = { id: string; name: string; salt: string; hash: string };
const globalDb = globalThis as typeof globalThis & { ledgerCatalog?: Database.Database };
function catalog() {
  if (globalDb.ledgerCatalog) return globalDb.ledgerCatalog;
  fs.mkdirSync(directory(), { recursive: true, mode: 0o700 });
  const db = new Database(path.join(directory(), 'access.sqlite'));
  db.exec(`CREATE TABLE IF NOT EXISTS Company(id TEXT PRIMARY KEY,name TEXT NOT NULL,handle TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS Session(digest TEXT PRIMARY KEY,company TEXT NOT NULL REFERENCES Company(id),expires INTEGER NOT NULL);`);
  globalDb.ledgerCatalog = db;
  return db;
}
export function setupAvailable() {
  if (catalog().prepare("SELECT id FROM Company WHERE id='original'").get()) return false;
  if (!fs.existsSync(setupPath()))
    fs.writeFileSync(setupPath(), randomBytes(16).toString('hex'), { mode: 0o600, flag: 'wx' });
  return true;
}
export function sessionId(raw?: string, touch = false) {
  if (!raw || raw.length !== 64) return null;
  const now = Date.now();
  const db = catalog();
  const row = db.prepare('SELECT company,expires FROM Session WHERE digest=? AND expires>?').get(digest(raw), now) as
    { company: string; expires: number } | undefined;
  if (touch && row && row.expires - now < 14 * 60000)
    db.prepare('UPDATE Session SET expires=? WHERE digest=?').run(now + 15 * 60000, digest(raw));
  return row?.company ?? null;
}
export function revoke(raw?: string) {
  if (raw) catalog().prepare('DELETE FROM Session WHERE digest=?').run(digest(raw));
}
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 67108864 }, (e, key) => (e ? reject(e) : resolve(key))),
  );
export async function access(action: 'open' | 'create' | 'setup', name: string, password: string, code: string) {
  const db = catalog();
  const handle = name.normalize('NFKC').trim().toLowerCase();
  const existing = db.prepare('SELECT * FROM Company WHERE handle=?').get(handle) as Company | undefined;
  const salt = existing?.salt ?? token();
  const hash = await derive(password, salt);
  let id: string;
  if (action === 'open') {
    if (!existing || !timingSafeEqual(hash, Buffer.from(existing.hash, 'hex')))
      throw new AppError(401, 'DENIED', 'Incorrect company name or password.');
    id = existing.id;
  } else {
    if (existing || db.prepare('SELECT id FROM Company WHERE handle=?').get(handle))
      throw badRequest('Choose a different company name.');
    if (action === 'setup') {
      if (
        !setupAvailable() ||
        !timingSafeEqual(Buffer.from(digest(code)), Buffer.from(digest(fs.readFileSync(setupPath(), 'utf8').trim())))
      )
        throw badRequest('Invalid or expired setup code.');
      id = 'original';
      if (!fs.existsSync(originalPath())) throw badRequest('Apply the database migrations first.');
    } else {
      id = randomUUID();
      const filename = companyPath(id);
      if (fs.existsSync(filename)) throw new Error('Company database collision');
      await promisify(execFile)(
        process.execPath,
        [path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'],
        { windowsHide: true, timeout: 60000, env: { ...process.env, DATABASE_URL: 'file:' + filename } },
      );
      await companyScope.run(id, () => prisma.settings.create({ data: { id: 'singleton', companyName: name } }));
    }
    db.prepare('INSERT INTO Company VALUES (?,?,?,?,?)').run(id, name, handle, salt, hash.toString('hex'));
    if (action === 'setup') fs.rmSync(setupPath(), { force: true });
  }
  const raw = token();
  db.prepare('DELETE FROM Session WHERE expires<=?').run(Date.now());
  db.prepare('INSERT INTO Session VALUES (?,?,?)').run(digest(raw), id, Date.now() + 15 * 60000);
  return raw;
}
async function current() {
  return sessionId((await cookies()).get(cookieName)?.value, true);
}
export function privatePage<A extends unknown[], R>(fn: (...args: A) => R) {
  return async (...args: A) => {
    const id = await current();
    if (!id) redirect('/unlock');
    return companyScope.run(id, () => fn(...args));
  };
}
export function privateApi<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    const id = await current();
    if (!id)
      return NextResponse.json(
        { success: false, error: { code: 'LOCKED', message: 'Open your company first.' } },
        { status: 401 },
      );
    return companyScope.run(id, () => fn(...args));
  };
}
