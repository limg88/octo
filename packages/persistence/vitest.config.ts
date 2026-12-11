import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The adapters are tested against a real Postgres. Where none is set up (`pnpm db:setup`), their
// tests are left out rather than failing on the connection.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url))
const hasTestDatabase = Boolean(process.env.DATABASE_OWNER_URL) || existsSync(envFile)

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', ...(hasTestDatabase ? [] : ['test/**'])],
    testTimeout: 30_000,
  },
})
