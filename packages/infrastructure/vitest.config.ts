import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Tests that start processes, worker threads and fake servers: slow shared machines need room.
const SLOW_MACHINE_TIMEOUT_MS = 30_000
// The originals are tested against a real S3-compatible storage. Where none is set up
// (`pnpm db:setup`), those tests are left out rather than failing on the connection.
const envFile = fileURLToPath(new URL('../../.env.local', import.meta.url))
const hasTestStorage = Boolean(process.env.OCTO_TEST_S3_URL) || existsSync(envFile)
const NEEDS_STORAGE = ['test/storage/s3-originals.test.ts']

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', ...(hasTestStorage ? [] : NEEDS_STORAGE)],
    testTimeout: SLOW_MACHINE_TIMEOUT_MS,
  },
})
