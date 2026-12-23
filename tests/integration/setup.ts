// Runs before every integration test file. Safety net in case the URL was not
// injected through the Vitest config (e.g. when running a single file directly).
if (process.env.DATABASE_URL !== 'file:./data/test-integration.db') {
  process.env.DATABASE_URL = 'file:./data/test-integration.db';
}

