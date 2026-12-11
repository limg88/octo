import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The ingestion and «Chiedi» are tested against a real Postgres. Where none is set up
// (`pnpm db:setup`), those tests are left out rather than failing on the connection.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url))
const hasTestDatabase = Boolean(process.env.DATABASE_OWNER_URL) || existsSync(envFile)

export default defineConfig({
  test: {
    exclude: [
      '**/node_modules/**',
      ...(hasTestDatabase
        ? []
        : [
            'test/ingestion.test.ts',
            'test/asking.test.ts',
            'test/readings.test.ts',
            'test/company.test.ts',
            'test/sharing.test.ts',
            'test/tickets.test.ts',
            'test/deliverables.test.ts',
            'test/closing.test.ts',
            'test/linked.test.ts',
          ]),
    ],
    testTimeout: 30_000,
  },
})
