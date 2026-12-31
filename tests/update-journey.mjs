// npm run build && node --test tests/update-journey.mjs
// Build the next patch in a disposable tree. No network, release, tag, or
// dependency installation is needed, and nothing runs in a user profile.
import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { inspectBackup } from './inspect-backup.mjs'
import { assetName, digest, packUpdate } from '../scripts/update-bundle.mjs'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const [major, minor, patch] = pkg.version.split('.')
const next = [major, minor, Number(patch) + 1].join('.')
let scratch, browser
before(async () => {
  mkdirSync('.cache', { recursive: true })
  scratch = mkdtempSync(resolve('.cache/update-rehearsal-'))
  for (const path of [
    'vite.config.ts',
    'output/pdf/lake-feedback.pdf',
    'src',
    'docs',
    'scripts/offline-worker.js',
    'public',
    'index.html',
  ])
    cpSync(path, join(scratch, path), { recursive: true })
  writeFileSync(join(scratch, 'package.json'), JSON.stringify({ ...pkg, version: next }))
  execFileSync(
    process.execPath,
    [resolve('node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'],
    { cwd: scratch, timeout: 120000, stdio: 'inherit' },
  )
  const folder = join(scratch, 'dist')
  const files = new Map()
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    files.set(path.slice(folder.length).replaceAll('\\', '/'), readFileSync(path))
  }
  const data = packUpdate(files, next)
  writeFileSync(join(scratch, assetName), data)
  writeFileSync(
    join(scratch, 'test-release.json'),
    JSON.stringify({ name: assetName, version: next, digest: 'sha256:' + digest(data) }),
  )
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
})
after(async () => {
  await browser?.close()
  if (scratch) rmSync(scratch, { recursive: true, force: true })
})

async function start(root, launcher, port = 0) {
  const python = launcher === 'Python'
  const script = pathToFileURL(resolve('tests/update-feed.mjs')).href
  const args = python
    ? ['-ISB', resolve('tests/update-feed.py'), String(port)]
    : ['--import', script, 'serve.mjs', '--port', String(port)]
  const p = spawn(python ? 'python3' : process.execPath, args, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: p.stdout })
  const events = []
  lines.on('line', (line) => {
    if (line.startsWith('Fixture')) events.push(line)
  })
  const [line] = await Promise.race([once(lines, 'line'), once(p, 'exit')])
  const origin = String(line).match(/http:\/\/127.0.0.1:\d+/)?.[0]
  assert.ok(origin, line)
  return {
    origin,
    events,
    async stop() {
      if (p.exitCode !== null || p.signalCode) return
      const exit = once(p, 'close')
      p.kill('SIGTERM')
      await exit
    },
  }
}

for (const [launcher, offline] of [
  ['Node', false],
  ['Node', true],
  ['Python', true],
])
  test(
    launcher +
      ' preserves a saved note across an in-app upgrade, reload and server restart' +
      (offline ? ' with an offline copy' : ''),
    { timeout: 240_000 },
    async (t) => {
      const root = mkdtempSync(join(scratch, 'Lumen portable '))
      for (const file of ['dist', 'scripts', 'launch', 'serve.mjs'])
        cpSync(file, join(root, file), { recursive: true })
      for (const file of [assetName, 'test-release.json']) cpSync(join(scratch, file), join(root, file))
      const original = readFileSync(join(root, 'dist/index.html'))
      let server = await start(root, launcher)
      const context = await browser.newContext({ reducedMotion: 'reduce' })
      t.after(async () => {
        await context.close()
        await server.stop()
      })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.setDefaultTimeout(15000)
      await page.goto(server.origin + '/#notes')
      const button = (name) => page.getByRole('button', { name, exact: true })
      const version = page.locator('meta[name=lumen-version]')
      await expect(version).toHaveAttribute('content', pkg.version)
      const title = 'Keep my own notes across upgrades'
      await button('New main note').first().click()
      await page.getByRole('textbox', { name: 'Note title' }).fill(title)
      const body = page.getByRole('textbox', { name: 'Note', exact: true })
      await body.fill('A private study entry.')
      await body.press('Control+Enter')
      const note = page.getByRole('heading', { name: title, exact: true })
      await expect(note).toBeVisible()
      const saved = page.url()
      await button('Settings').click()
      let other
      if (offline) {
        await button('Enable offline access').click()
        await expect(page.getByText('Ready offline in this browser.', { exact: true })).toBeVisible({
          timeout: 90_000,
        })
        other = await context.newPage()
        await other.goto(server.origin + '/#desk')
        await expect(other.getByRole('heading', { name: 'Desk', exact: true })).toBeVisible()
        await page.bringToFront()
      }
      await button('Updates').click()
      const panel = page.getByRole('region', { name: 'Lumen updates' })
      await expect(button('Check for updates')).toBeEnabled()
      assert.deepEqual(server.events, [])
      await button('Check for updates').click()
      await expect(panel).toContainText('Lumen ' + next + ' is available')
      assert.deepEqual(server.events, ['Fixture release check'])
      const [copy] = await Promise.all([page.waitForEvent('download'), button('Back up first').click()])
      assert.equal(await copy.failure(), null)
      assert.match(copy.suggestedFilename(), /\.lumen$/)
      const before = inspectBackup(readFileSync(await copy.path()))
      assert.ok(before.attachments.length > 0 && before.data.notes.some((note) => note.title === title))
      await button('Install update').click()
      await expect(panel).toContainText('Lumen ' + next + ' is installed.', { timeout: 30_000 })
      assert.deepEqual(server.events, [
        'Fixture release check',
        'Fixture release check',
        'Fixture download',
      ])
      await expect(version).toHaveAttribute('content', pkg.version)
      await expect(page).toHaveURL(saved)
      // Consent to install does not imply consent to reload. Closing the
      // dialog and returning later must still allow a last local backup.
      await page.keyboard.press('Escape')
      await expect(note).toBeVisible()
      await button('Settings').click()
      await button('Updates').click()
      await expect(button('Reload Lumen')).toBeEnabled()
      const [lastCopy] = await Promise.all([
        page.waitForEvent('download'),
        button('Back up first').click(),
      ])
      const last = inspectBackup(readFileSync(await lastCopy.path()))
      assert.deepEqual(last.data, before.data)
      assert.deepEqual(last.attachments, before.attachments)
      if (other) {
        await button('Reload Lumen').click()
        await expect(panel).toContainText('Close the other Lumen tabs', { timeout: 90_000 })
        await expect(version).toHaveAttribute('content', pkg.version)
        await other.close()
      }
      await button('Reload Lumen').click()
      await expect(version).toHaveAttribute('content', next, { timeout: 90_000 })
      await expect(page).toHaveURL(saved)
      await expect(note).toBeVisible()
      await expect(page.getByRole('article')).toContainText('A private study entry.')
      await button('Settings').click()
      await button('Updates').click()
      await button('Check for updates').click()
      await expect(panel).toContainText('You’re up to date.')
      const [second] = await Promise.all([
        page.waitForEvent('download'),
        button('Export backup').click(),
      ])
      const after = inspectBackup(readFileSync(await second.path()))
      assert.deepEqual(after.data, before.data)
      assert.deepEqual(after.sizes, before.sizes)
      assert.deepEqual(after.attachments, before.attachments)
      await page.keyboard.press('Escape')
      const port = new URL(server.origin).port
      await server.stop()
      if (offline) {
        await context.setOffline(true)
        await page.reload()
        await expect(note).toBeVisible()
        await expect(version).toHaveAttribute('content', next)
        await context.setOffline(false)
      }
      server = await start(root, launcher, port)
      execFileSync(process.execPath, ['scripts/check-local.mjs', '--running', port], {
        cwd: root,
        timeout: 15000,
      })
      assert.deepEqual(readFileSync(join(root, 'dist/index.html')), original)
      await page.reload()
      await expect(note).toBeVisible()
      await expect(version).toHaveAttribute('content', next)
      assert.deepEqual(server.events, [])
      if (offline) {
        // Damage only the rehearsal's managed copy. The launcher falls
        // back to dist, while the open tab still has the newer version.
        await server.stop()
        const slot = join(root, '.lumen-update-v1-a')
        const installed = readFileSync(slot)
        writeFileSync(slot, 'Interrupted download')
        server = await start(root, launcher, port)
        await button('Settings').click()
        await button('Updates').click()
        await expect(panel).toContainText('This tab is newer than the local files')
        await expect(button('Reload Lumen')).toHaveCount(0)
        assert.deepEqual(server.events, [])
        await button('Check for updates').click()
        await expect(panel).toContainText(next + ' can be restored')
        await expect(button('Install update')).toHaveCount(0)
        await button('Repair local files').click()
        await expect(panel).toContainText('You’re up to date.', { timeout: 30_000 })
        assert.deepEqual(server.events, [
          'Fixture release check',
          'Fixture release check',
          'Fixture download',
        ])
        assert.deepEqual(readFileSync(slot), installed)
        await expect(button('Reload Lumen')).toHaveCount(0)
        await page.keyboard.press('Escape')
        await expect(note).toBeVisible()
        await expect(page).toHaveURL(saved)
        await server.stop()
        server = await start(root, launcher, port)
        execFileSync(process.execPath, ['scripts/check-local.mjs', '--running', port], {
          cwd: root,
          timeout: 15000,
        })
        await page.reload()
        await expect(note).toBeVisible()
        await expect(version).toHaveAttribute('content', next)
        assert.deepEqual(server.events, [])
      }
      assert.deepEqual(errors, [])
    },
  )
