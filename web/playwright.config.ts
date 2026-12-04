import { defineConfig, devices } from '@playwright/test'

const API_PORT = 8010
const WEB_PORT = 5199

/** E2E against the real API: Django on a dedicated database, reseeded with seed_demo on every run, behind the Vite proxy. */
export default defineConfig({
  testDir: './e2e',
  testIgnore: /live-.*.spec.ts/,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: `uv run python manage.py migrate --noinput && uv run python manage.py seed_demo && uv run python manage.py runserver 127.0.0.1:${API_PORT} --noreload`,
      cwd: '../backend',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgres://pow:pow@localhost:5432/pow_e2e',
        CSRF_TRUSTED_ORIGINS: `http://localhost:${WEB_PORT}`,
        CELERY_TASK_ALWAYS_EAGER: 'true',
        DEMO_LOGIN: 'true',
      },
    },
    {
      command: `npm run dev -- --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      env: { VITE_APP_MODE: 'demo', API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}` },
      timeout: 120_000,
    },
  ],
})
