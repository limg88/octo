import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The ingestion is tested against a real Postgres. Where none is set up (`pnpm db:setup`), that
// test is left out rather than failing on the connection.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url))
const hasTestDatabase = Boolean(process.env.DATABASE_OWNER_URL) || existsSync(envFile)

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', ...(hasTestDatabase ? [] : ['test/ingestion.test.ts'])],
    testTimeout: 30_000,
  },
})
