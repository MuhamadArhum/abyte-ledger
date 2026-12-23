import 'dotenv/config';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Resolve a relative SQLite URL against the project root so that Prisma CLI
// commands and the application always point at the same database file.
function resolveDatasourceUrl(): string {
  const raw = process.env.DATABASE_URL ?? 'file:./data/abyte-ledger.db';
  if (raw === ':memory:' || !raw.startsWith('file:')) return raw;
  const filePath = raw.slice('file:'.length);
  if (path.isAbsolute(filePath)) return `file:${filePath}`;
  return `file:${path.resolve(process.cwd(), filePath)}`;
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: resolveDatasourceUrl(),
  },
});
