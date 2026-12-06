import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'memories.smoke.spec.ts',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3104', trace: 'off', screenshot: 'only-on-failure', timezoneId: 'America/Los_Angeles' },
  projects: [{ name: 'chromium', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } }],
});
