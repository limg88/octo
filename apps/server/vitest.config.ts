import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// What the server keeps is tested against a real Postgres and a real object storage. Where none
// is set up (`pnpm db:setup`), those tests are left out rather than failing on the connection:
// the Linux job of CI sets them up and runs them all. A test that opens a database of its own
// (`createTestDatabase`) belongs in this list.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url))
const hasTestDatabase = Boolean(process.env.DATABASE_OWNER_URL) || existsSync(envFile)
const NEEDS_DATABASE = [
  'test/asking.test.ts',
  'test/closing.test.ts',
  'test/company.test.ts',
  'test/create-project.test.ts',
  'test/deliverables.test.ts',
  'test/engine.test.ts',
  'test/feed-settings.test.ts',
  'test/ingestion.test.ts',
  'test/kept-today.test.ts',
  'test/linked.test.ts',
  'test/openai-engine.test.ts',
  'test/projects-from-web.test.ts',
  'test/readings.test.ts',
  'test/scene.test.ts',
  'test/sharing.test.ts',
  'test/texts.test.ts',
  'test/tickets.test.ts',
]

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', ...(hasTestDatabase ? [] : NEEDS_DATABASE)],
    testTimeout: 30_000,
  },
})
