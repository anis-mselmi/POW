import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['server/**/*.test.ts', 'shared/**/*.test.ts'],
    env: { VITE_APP_MODE: 'demo' },
    // Server tests boot an in-memory PostgreSQL (WASM) per test; allow for slow, loaded machines.
    testTimeout: 30_000,
  },
})
