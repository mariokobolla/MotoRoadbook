import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './src/test/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: 'http://localhost:4175',
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npm run preview -- --port 4175 --strictPort',
    url: 'http://localhost:4175',
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
