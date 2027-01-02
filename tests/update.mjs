// Run from source with two compiled directories, e.g.
// node tests/update.mjs ../previous/Lumen-local/dist dist
// Each rehearsal uses a new Chromium context, a random loopback port and
// the production server. It never uses an existing profile or browser tab.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { inspectBackup } from './inspect-backup.mjs'
import { serve } from './local-server.mjs'
import { chromium, expect } from '@playwright/test'

const [previous, current = 'dist'] = process.argv.slice(2)
assert(previous, 'Supply an older compiled directory and the new one')
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)

const button = (p, name) => p.getByRole('button', { name, exact: true })
const entry = (p) => p.locator('script[src][type="module"]').first().getAttribute('src')

async function exportFromSettings(p) {
  const download = p.waitForEvent('download')
  await button(p, 'Export backup').click()
  return inspectBackup(await readFile(await (await download).path()))
}

const browser = await chromium.launch({ executablePath })
let server
try {
  const context = await browser.newContext()
  context.setDefaultTimeout(60000)
  server = await serve(previous)
  const origin = server.origin
  const old = await context.newPage()
  const errors = []
  context.on('weberror', (error) => errors.push(error.error().message))
  await old.goto(origin + '#desk')
  await button(old, 'Settings').click()
  await button(old, 'Enable offline access').click()
  await expect(old.getByText('Ready offline in this browser.', { exact: true })).toBeVisible({
    timeout: 120000,
  })
  const initialEntry = await entry(old)
  const response = await old.reload()
  assert(response.fromServiceWorker(), 'Expected control by the old worker')
  await expect(old.getByRole('heading', { name: /^(Today|Desk)$/ })).toBeVisible()
  await server.stop()
  server = await serve(current, new URL(origin).port)
  assert.equal(server.origin, origin)
  // Keep reading while the second edition installs. The old app must be
  // usable up to the moment the last open window is closed.
  const incoming = context.waitForEvent('serviceworker')
  await old.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    await reg.update()
  })
  await expect
    .poll(
      () =>
        old.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration('/')
          return { waiting: reg?.waiting?.state, installing: !!reg?.installing }
        }),
      { timeout: 120000 },
    )
    .toEqual({ waiting: 'installed', installing: false })
  assert.equal(await entry(old), initialEntry)
  await old.keyboard.press('n')
  const text = 'My observation before the upgrade'
  await old.getByRole('textbox', { name: 'Note title', exact: true }).fill(text)
  await old
    .getByRole('textbox', { name: 'Note', exact: true })
    .fill('The lake absorbed light. [[Feedback loops]]')
  await old.getByRole('textbox', { name: 'Tags', exact: true }).fill('Long Term, #LIGHT, light')
  await old.keyboard.press('Control+Enter')
  await expect(old.getByText(/^(Note|Main note) saved$/)).toBeVisible()
  await button(old, 'Settings').click()
  const before = await exportFromSettings(old)
  assert(before.data.notes.some((n) => n.title === text && n.body.includes('[[Feedback loops]]')))
  // Preserve the previous reader's preference even on the first offline load.
  await old.evaluate(() => localStorage.setItem('lumen-appearance', 'night'))
  const worker = await incoming
  await context.setOffline(true)
  await old.close()
  // Closing the last client allows activation, which can still be pending
  // when close resolves. Wait outside the origin so no new client blocks it.
  await expect
    .poll(
      () =>
        worker.evaluate(() => ({
          active: self.registration.active?.state,
          waiting: !!self.registration.waiting,
        })),
      { timeout: 30000 },
    )
    .toEqual({ active: 'activated', waiting: false })
  const next = await context.newPage()
  const loaded = await next.goto(origin + '#desk')
  assert(loaded.fromServiceWorker(), 'Expected a cold offline launch')
  await expect(next.getByRole('heading', { name: 'Desk', exact: true })).toBeVisible({ timeout: 45000 })
  const nextEntry = await entry(next)
  assert.notEqual(nextEntry, initialEntry, 'Still running the previous edition')
  assert((await readFile(resolve(current, 'index.html'), 'utf8')).includes(nextEntry))
  await expect(next.locator('html')).toHaveAttribute('data-appearance', 'night')
  const moonlight = await next.goto(origin + '?theme=moonlight#desk')
  assert(moonlight.fromServiceWorker(), 'The offline copy did not handle the setup link')
  await expect(next.locator('.hero')).toBeVisible({ timeout: 30000 })
  await expect(next.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
  assert.equal(next.url(), origin + '#desk')
  await next.evaluate(async () => {
    for (const src of ['/moonlight.webp', '/moonlight.svg']) {
      const image = new Image()
      image.src = src
      await image.decode()
    }
  })
  await button(next, 'Settings').click()
  const after = await exportFromSettings(next)
  // Topic tags are the only changed data in this upgrade. Check every other
  // field, including the typed link, the attachments and the deck names.
  const expected = structuredClone(before.data)
  for (const note of expected.notes) {
    note.tags = [...new Set(note.tags.map((tag) => tag.toLowerCase()))]
  }
  assert.deepEqual(after.data.notes.find((note) => note.title === text).tags, ['long term', 'light'])
  assert.deepEqual(after.data, expected)
  assert.deepEqual(after.sizes, before.sizes)
  assert(after.attachments.equals(before.attachments), 'Book or image bytes changed')
  await next.keyboard.press('Escape')
  await next.keyboard.press('q')
  await expect(next.getByRole('dialog', { name: 'One-day check' })).toBeVisible()
  await next.keyboard.press('Escape')
  await next.getByRole('button', { name: /The Art of Memory/ }).click()
  await expect(next.locator('.reader')).toHaveAttribute('data-moonlight', '', { timeout: 30000 })
  await expect(
    next
      .getByRole('region', { name: 'Reading area' })
      .getByText(/musician/i)
      .first(),
  ).toBeVisible({ timeout: 30000 })
  for (const version of [2, 3, 4, 5, 6]) {
    const result = await next.evaluate(
      (version) =>
        new Promise((resolve) => {
          const opening = indexedDB.open('lumen-library', version)
          opening.onerror = () => resolve(opening.error?.name)
          opening.onsuccess = () => {
            opening.result.close()
            resolve('opened')
          }
        }),
      version,
    )
    assert.equal(result, 'VersionError', 'An earlier database writer could open v' + version)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline update passed',
    initialEntry,
    '→',
    nextEntry,
    after.data.notes.length,
    'notes,',
    after.attachments.length,
    'unchanged attachment bytes',
  )
} finally {
  await browser.close()
  await server?.stop()
}
