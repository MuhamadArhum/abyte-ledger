# Architecture

A single Next.js App Router process serves React pages, JSON route handlers and file downloads. Pages under src/app/(dashboard) read services on the server. Interactive controls under src/features submit requests to /api. Forms use React Hook Form and Zod. The server validates inputs independently.

Party and transaction services coordinate Prisma writes, sequence allocation and audit records. Dashboard, ledger and report services use the shared accounting functions and database aggregations. BigInt values cross JSON boundaries as decimal strings. The export handler loads jsPDF, AutoTable and ExcelJS on demand. The print view renders the full statement with print CSS.

## Interfaces

- GET /api/health, /api/dashboard, /api/ledger/{partyId}, /api/database-info and /api/change-history.
- GET and POST /api/parties and /api/transactions. GET, PATCH and DELETE on individual IDs. POST to an ID's /restore or a party's /archive. GET /api/parties/options supports search.
- GET /api/reports/{type} and /api/reports/export with type and format (xlsx or pdf). Print from /print/reports.
- GET and PATCH /api/settings. POST or DELETE /api/settings/logo.
- GET /api/backup?type=json or type=db. POST /api/backup/restore accepts the JSON object and replaces records.

The system assumes a trusted private network, with same-origin checks, request limits, process-local throttling and company passwords. Change history records operations and timestamps without identifying people. Large statements, exports and backups can require memory proportional to matching history. Page sizes limit browser rows. Use one process and monitor resource consumption.

## Company boundary

The unlock screen sends a company name and password to POST /api/access. A server-only SQLite catalog stores salted scrypt hashes and hashed opaque session tokens. The cookie is HttpOnly, SameSite Strict and Secure on HTTPS. Lock revokes the current session. The health endpoint returns operational data only. All financial pages, metadata and route handlers use privatePage or privateApi. These wrappers bind database selection to the validated session through AsyncLocalStorage. Never take a database path or company ID from request data. Each company has its own financial database, settings, sequence and history. Anyone with the company password has full access to that company.
