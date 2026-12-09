import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against a running stack (backend dev profile with MOCK providers + `ng serve`).
 * E2E_BASE_URL defaults to the dev server; set E2E_BROWSER_CHANNEL=chrome to use an installed Chrome.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:4290',
    trace: 'retain-on-failure',
    channel: process.env['E2E_BROWSER_CHANNEL'] || undefined,
  },
  projects: [
    { name: 'mobile-360', use: { ...devices['Pixel 5'], viewport: { width: 360, height: 780 } } },
    { name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } },
  ],
});
