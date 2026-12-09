import { defineConfig } from '@playwright/test'

// Two servers: the dev server for most flows, and the production build for what only
// exists there (the service worker). Both use the Google Chrome already installed.
export default defineConfig({
  testDir: './e2e',
  // Three workers made Chrome launches time out on this Mac while the local stack runs;
  // two keep the suite at about 15 s with no launch failures.
  workers: 2,
  use: { channel: 'chrome' },
  // Tests tagged @slow wait out a real token lifetime (5 minutes): `npm run e2e:slow` runs them.
  grep: process.env.SLOW ? /@slow/ : undefined,
  grepInvert: process.env.SLOW ? undefined : /@slow/,
  projects: [
    {
      name: 'dev',
      testIgnore: /build\.spec\.ts/,
      use: { baseURL: 'http://localhost:5173' },
    },
    {
      name: 'build',
      testMatch: /build\.spec\.ts/,
      use: { baseURL: 'http://localhost:4173' },
      // The speed budgets are measured with nothing else running: after every dev test, never beside
      // one (a Chrome recording audio in the other worker stretched a task past 50 ms, M7).
      dependencies: ['dev'],
    },
  ],
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
    },
    {
      command: 'npm run build && npm run preview',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
})
