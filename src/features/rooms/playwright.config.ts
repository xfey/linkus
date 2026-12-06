import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'smoke.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  outputDir: './.artifacts/playwright',
  use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', browserName: 'chromium', baseURL: 'http://127.0.0.1:3103', trace: 'off', video: 'off', screenshot: 'only-on-failure' },
  projects: [{ name: 'track-c-chromium' }],
});
