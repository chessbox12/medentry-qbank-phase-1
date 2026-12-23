import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/static',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  use: {
    baseURL: 'http://127.0.0.1:5190/medentry-qbank-phase-1',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'GITHUB_PAGES=true VITE_STATIC_DEMO=true npm run build && GITHUB_PAGES=true npx vite preview --host 127.0.0.1 --port 5190',
    url: 'http://127.0.0.1:5190/medentry-qbank-phase-1/',
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
