import { defineConfig } from '@playwright/test'

// Two servers: the dev server for most flows, and the production build for what only
// exists there (the service worker). Both use the Google Chrome already installed.
export default defineConfig({
  testDir: './e2e',
  use: { channel: 'chrome' },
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
