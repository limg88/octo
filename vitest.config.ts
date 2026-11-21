import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/desktop', 'apps/server'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.{ts,tsx}', 'apps/*/src/**/*.{ts,tsx}'],
      // Composition roots and Electron wiring (main process, preload, renderer entry) are
      // exercised by the demos, not by unit tests.
      exclude: [
        '**/index.ts',
        'apps/desktop/src/main/**',
        'apps/server/src/main.ts',
        'apps/server/src/worker.ts',
        'apps/server/src/remote.ts',
        'apps/web/src/main.tsx',
        'apps/desktop/src/preload/**',
        'apps/desktop/src/renderer/main.tsx',
      ],
      reporter: ['text-summary', 'html'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
