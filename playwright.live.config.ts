import { defineConfig, devices } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Live-mode E2E: an isolated API (temporary database, test admin) behind the Vite proxy. Requires network access for DNS checks and, if configured, Gemini. */
const dataDir = mkdtempSync(join(tmpdir(), 'sb-e2e-'))

export default defineConfig({
  testDir: './e2e',
  testMatch: /live-.*\.spec\.ts/,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5198', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: 'npx tsx --env-file-if-exists=server/.env server/src/index.ts',
      url: 'http://127.0.0.1:8798/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PORT: '8798',
        APP_ORIGIN: 'http://localhost:5198',
        PGLITE_DIR: join(dataDir, 'db'),
        UPLOAD_DIR: join(dataDir, 'uploads'),
        ADMIN_EMAILS: 'admin@e2e.test',
        TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64'),
      },
    },
    {
      command: 'npm run dev -- --port 5198 --strictPort',
      url: 'http://localhost:5198',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_APP_MODE: 'live', API_PROXY_TARGET: 'http://127.0.0.1:8798' },
    },
  ],
})
