import { defineConfig } from '@playwright/test'
import config from './playwright.config'
const engine = process.env.LUMEN_BROWSER === 'webkit' ? 'webkit' : 'firefox'
const port = engine === 'webkit' ? 4192 : 4191
const baseURL = 'http://127.0.0.1:' + port
const directory = '.cache/' + engine + '-build'
export default defineConfig({
  ...config,
  workers: 1,
  timeout: 75000,
  outputDir: '.cache/' + engine + '-results',
  use: { ...config.use, baseURL, browserName: engine, launchOptions: {} },
  webServer: {
    command:
      'npm run build -- --bypass-lock --outDir ' +
      directory +
      ' --logLevel error && node serve.mjs --dir ' +
      directory +
      ' --port ' +
      port,
    url: baseURL,
    timeout: 180000,
  },
})
