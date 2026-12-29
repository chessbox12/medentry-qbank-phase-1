import { defineConfig } from '@playwright/test';

// E2E does not need a watch process or its IPC pipe. Playwright owns both
// loopback processes and the global setup still checks both database identities.
const isolatedServer = {
  env: {
    NODE_ENV: 'test',
    GITHUB_PAGES: 'false',
    VITE_STATIC_DEMO: 'false',
    PORT: '4173',
    MEDENTRY_DB_PATH: './data/e2e.sqlite',
    MEDENTRY_IMPORTED_BANK_FILES: '',
    MEDENTRY_TRUSTED_BUNDLE_DIGESTS: '',
    MEDENTRY_TRUSTED_VALIDATION_DIGESTS: '',
  },
  reuseExistingServer: process.env.PW_REUSE_SERVER === '1',
  timeout: 30_000,
  stdout: 'pipe',
  stderr: 'pipe',
} as const;

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/check-server.ts',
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
  webServer: [
    { ...isolatedServer, command: 'node --import tsx server/index.ts', url: 'http://127.0.0.1:4173/api/health' },
    { ...isolatedServer, command: 'vite --host 127.0.0.1 --strictPort', url: 'http://127.0.0.1:5173/api/health' },
  ],
});
