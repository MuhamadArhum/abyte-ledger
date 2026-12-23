# Abyte Ledger

A party ledger for individuals and small businesses, developed by **AbyteSol**. Innovate. Connect. Grow.

## Run locally

Use Node 24 LTS and npm. From the repository root in PowerShell, run the following commands. Preserve any existing .env.

```powershell
npm ci
if (!(Test-Path .env)) {Copy-Item .env.example .env}
npm run db:generate
npm run db:deploy
npm run dev
```

Open [Abyte Ledger](http://localhost:3000). If your system resolves localhost only to IPv6, use http://127.0.0.1:3000. Keep the app on loopback or a trusted private network.

### Company access

- For a separate empty ledger choose New company, enter a unique company name, then set and confirm a password of at least 10 characters. There is no public company list.
- For records already in the original SQLite file choose Protect existing ledger once. Use the code in data/abyte-ledger.db.private/setup-code.txt on the host. Set the name you will use for access and a password. The code is invalidated after setup. Keep it private.
- Choose Open company next time. The access name is fixed even if the printed name changes in Settings. Keep the password in a password manager. There is no email recovery or password hint.
- Sessions expire after 15 minutes of inactivity. Press Lock in the header before handing over a shared browser. Tabs in the same browser profile share an unlocked company. Use separate browser profiles for simultaneous work. Files already downloaded remain available on disk.
- This protects web access. SQLite, backups and the access directory need private filesystem permissions. Anyone with direct filesystem access can read database files. See docs/BACKUP.md before migrating or restoring.

Under Settings, enter company information, currency and preferences. Enter a party name and press Enter to open its ledger. For an initial balance choose More details & opening balance before saving. In the ledger, enter Details, optional Narration and either a debit or credit, then press Enter to save and start the next row. Record debits for amounts owed to you and credits for payments received. Review the party statement before sharing or printing. Archive unused parties to retain their histories.

## Operations

- Run `npm run build` then `npm start` to test production mode with the dev server stopped.
- Run `npm run db:migrate` for schema development on a disposable development database. Apply reviewed migrations with `npm run db:deploy`. Use `npm run db:studio` for local inspection only. Direct edits bypass accounting rules.
- Optional demo in a fresh PowerShell session only. Set `$env:DATABASE_URL='file:./data/demo.db'`, run db:deploy, db:seed and dev in that session. Close it afterward. The seed creates a sample party without transactions.
- Run `npm test`, `npm run typecheck` and `npm run lint`. Install Chromium with `npx playwright install chromium` or select installed Chrome with `$env:PW_CHANNEL='chrome'`. Run `npm run test:e2e` for a production build and ordered browser workflows. Port 3100 must be available. Never put real records in data/test-integration.db or data/test-e2e.db. The suites recreate them.
- Use Settings ? Data & Backup for downloads and JSON recovery. Keep backup files private.

See [architecture](docs/ARCHITECTURE.md), [accounting](docs/ACCOUNTING.md), [database](docs/DATABASE.md), [backup](docs/BACKUP.md), [deployment](docs/DEPLOYMENT.md) and [verification](IMPLEMENTATION.md).
