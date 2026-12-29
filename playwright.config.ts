import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4180'
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)

export default defineConfig({
  testDir: './tests/integration',
  testMatch: '**/*.pw.ts',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath },
    viewport: { width: 1440, height: 960 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    // Keep the suite isolated from edits and hot reloads in an active workspace.
    command:
      'npm run build -- --outDir .cache/reviewer --logLevel warn && npm run preview -- --outDir .cache/reviewer --host 127.0.0.1 --port 4180 --strictPort --bypass-lock',
    timeout: 120_000,
    stdout: 'pipe',
    url: baseURL,
    reuseExistingServer: false,
  },
})
