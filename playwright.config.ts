import { defineConfig, devices } from '@playwright/test';

const WEB = 'http://localhost:5173';
const PREVIEW = 'http://localhost:4173';
const SYNC = 'http://localhost:3030';
const IMPORTER = 'http://localhost:8000';

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: WEB, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @lf-local/web dev',
      url: WEB,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Production build + preview: the PWA service worker only exists here, not on the dev server.
      command: 'pnpm --filter @lf-local/web build && pnpm --filter @lf-local/web preview',
      url: PREVIEW,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      command: 'pnpm --filter @lf-local/sync-server start',
      url: `${SYNC}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { PORT: '3030', DATA_DIR: './.e2e-data' },
    },
    {
      command: 'pnpm --filter @lf-local/importer start',
      url: `${IMPORTER}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
