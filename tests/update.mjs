// Run from source with two compiled directories, e.g.
// node tests/update.mjs ../previous/Lumen-local/dist dist
// Each rehearsal uses a new Chromium context, a random loopback port and
// the production server. It never uses an existing profile or browser tab.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { relative, resolve } from 'node:path'
import { chromium, expect } from '@playwright/test'

const [previous, current = 'dist'] = process.argv.slice(2)
assert(previous, 'Supply an older compiled directory and the new one')
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)

async function serve(path, port = '0') {
  const child = spawn(
    process.execPath,
    ['serve.mjs', '--port', port, '--dir', relative(process.cwd(), resolve(path))],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  )
  for await (const line of createInterface({ input: child.stdout })) {
    const address = line.match(/^Lumen is ready at (http:\/\/127\.0\.0\.1:\d+\/)$/)
    if (!address) continue
    return {
      origin: address[1],
      async stop() {
        if (child.exitCode !== null || child.signalCode) return
        const stopped = once(child, 'exit')
        child.kill('SIGTERM')
        await stopped
      },
    }
  }
  throw Error('Lumen did not start from ' + path)
}

const button = (p, name) => p.getByRole('button', { name, exact: true })
const entry = (p) => p.locator('script[src][type="module"]').first().getAttribute('src')

async function exportFromSettings(p) {
  const download = p.waitForEvent('download')
  await button(p, 'Export backup').click()
  const bytes = await readFile(await (await download).path())
  // The small sample library fits in a single metadata section.
  assert.match(bytes.subarray(0, 8).toString(), /^LUMEN-[2-5]\n$/)
  const end = 12 + bytes.readUInt32BE(8)
  const { data, sizes } = JSON.parse(bytes.subarray(12, end).toString())
  return { data, sizes, attachments: bytes.subarray(end, -4) }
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
  await expect(old.getByRole('heading', { name: 'Today' })).toBeVisible()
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
  await old.keyboard.press('Control+Enter')
  await expect(old.getByText('Note saved', { exact: true })).toBeVisible()
  await button(old, 'Settings').click()
  const before = await exportFromSettings(old)
  assert(before.data.notes.some((n) => n.title === text && n.body.includes('[[Feedback loops]]')))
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
  await expect(next.getByRole('heading', { name: 'Today' })).toBeVisible({ timeout: 45000 })
  const nextEntry = await entry(next)
  assert.notEqual(nextEntry, initialEntry, 'Still running the previous edition')
  assert((await readFile(resolve(current, 'index.html'), 'utf8')).includes(nextEntry))
  await button(next, 'Settings').click()
  const after = await exportFromSettings(next)
  assert.deepEqual(after.data, before.data)
  assert.deepEqual(after.sizes, before.sizes)
  assert(after.attachments.equals(before.attachments), 'Book or image bytes changed')
  await next.keyboard.press('Escape')
  await next.keyboard.press('q')
  await expect(next.getByRole('dialog', { name: 'One-day check' })).toBeVisible()
  await next.keyboard.press('Escape')
  await next.getByRole('button', { name: /The Art of Memory/ }).click()
  await expect(
    next
      .getByRole('region', { name: 'Reading area' })
      .getByText(/musician/i)
      .first(),
  ).toBeVisible({ timeout: 30000 })
  for (const version of [2, 3]) {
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
