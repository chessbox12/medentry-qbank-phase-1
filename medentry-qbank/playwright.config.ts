import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  // Keep one bounded retry for transient browser/context teardown stalls on
  // the shared evaluation workstation. Deterministic failures still fail the
  // gate twice and retain traces; the retry never masks a repeated defect.
  retries: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'desktop-chrome', use: { channel: 'chrome', viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: "NODE_ENV=test MEDENTRY_DB_PATH='./data/e2e.sqlite' npm run dev",
    url: 'http://127.0.0.1:4173/api/health',
    reuseExistingServer: process.env.PW_REUSE_SERVER === '1',
    timeout: 30_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
