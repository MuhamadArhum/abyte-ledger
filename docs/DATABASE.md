# SQLite storage

The default DATABASE_URL is file:./data/abyte-ledger.db. Prisma CLI configuration and src/lib/prisma.ts resolve it from the working directory. Run all commands from the repository root. The runtime creates the parent directory. Keep the database, journals and backups outside public and version control.

Party has a unique partyCode. Transaction has a restrictive party foreign key, unique transactionNumber and idempotencyKey, and nullable deletedAt. Sequence advances within the creation transaction. Settings uses the singleton ID. ChangeHistory stores serialized previous and new values. The initial migration defines constraints and indexes. Accounting dates are ISO YYYY-MM-DD text. Audit timestamps are instants.

WAL persists in the database. The better-sqlite3 adapter enables foreign keys by default and uses a 5,000 ms timeout. Inspect the live connection under Settings ? Data & Backup. Verify WAL and foreign keys after upgrades. Leave the disk local and writable. Never copy just the live main file while WAL is active.

Before applying migrations, make a tested snapshot. Run npm run db:generate and npm run db:deploy. Stop on failure and retain the existing database and logs. Never run reset or destructive schema synchronization against business data.

Migration 20261217183000_transaction_narration adds optional text to each transaction. Details uses the existing description. Narration has its own field separate from notes. Older JSON backups load with a blank narration. Ledger serial numbers follow chronological transaction order within the selected period before search or pagination.
