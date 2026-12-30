// LUMEN_BROWSER=firefox node tests/trial-journey.mjs [path/to/Lumen-trial.html]
// The single-file journey needs neither a server nor an adjacent model file.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit, expect as playwrightExpect } from '@playwright/test'
import { inspectBackup } from './inspect-backup.mjs'

const input = resolve(process.argv[2] || 'release/Lumen-trial.html')
const name = process.env.LUMEN_BROWSER || 'chromium'
const engine = { chromium, firefox, webkit }[name]
assert(engine?.launch, 'Choose chromium, firefox or webkit')
const executablePath =
  engine === chromium
    ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
    : undefined
const expect = playwrightExpect.configure({ timeout: 15000 })

// Count actual model reads and completed worker scans. A passing UI alone
// could hide a broken worker, because the local fallback gives the same answer.
function observeModel() {
  const model = window.lumenTrialFile('potion-en-v1.bin')
  if (!model.startsWith('blob:')) throw Error('Expected a model embedded in the trial')
  const read = window.fetch
  const stats = (window.scanStats = { reads: 0, completed: 0, blocked: 0 })
  window.fetch = function (url, options) {
    if (String(url) === model) stats.reads++
    return read.call(this, url, options)
  }
  window.Worker = class extends Worker {
    constructor(url, options) {
      if (window.blockWorkers) {
        stats.blocked++
        throw Error('Worker blocked')
      }
      super(url, options)
      this.addEventListener('message', ({ data }) => {
        if (String(url).startsWith('blob:') && Array.isArray(data?.positions)) stats.completed++
      })
    }
  }
}

const folder = await mkdtemp(join(tmpdir(), 'Lumen journey '))
const local = join(folder, 'Lumen trial.html')
const url = pathToFileURL(local).href
const errors = []
let browser
try {
  await copyFile(input, local)
  browser = await engine.launch({ executablePath })
  const context = await browser.newContext({
    offline: true,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
  })
  context.setDefaultTimeout(30000)
  context.on('weberror', (event) => errors.push(event.error().message.slice(0, 250)))
  context.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 300))
  })
  context.on('request', (request) => {
    if (request.isNavigationRequest() && request.url().split('#')[0] === url) return
    if (!/^(blob|data):/.test(request.url())) errors.push(request.url().slice(0, 180))
  })
  await context.route(/^(https?|ftp):/i, (route) => route.abort())
  const page = await context.newPage()
  page.on('websocket', (socket) => errors.push(socket.url().slice(0, 180)))
  page.on('dialog', async (dialog) => {
    if (dialog.type() !== 'beforeunload') errors.push(dialog.type())
    await dialog.accept()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByRole('textbox', { name, exact: true })
  const key = (key) => page.keyboard.press(key)
  const ready = () => button('Backup options').waitFor({ timeout: 45000 })
  const resources = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((entry) => !/^(blob|data):/.test(entry.name))
        .map((entry) => entry.name.slice(0, 180)),
    )
  const exportFile = async () => {
    await button('Backup options').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button('Export backup').click(),
    ])
    return readFile(await download.path())
  }
  await page.goto(url)
  await ready()
  await page.evaluate(observeModel)
  await key('g')
  await key('a')
  await expect(page.getByRole('heading', { name: 'Maps', exact: true })).toBeVisible()
  await button('Try sample train').click()
  const step = page.getByRole('complementary', { name: 'Selected step' }).getByRole('heading')
  await expect(step).toHaveText('Fluency and familiarity')
  await key('j')
  await expect(step).toHaveText('Retrieval practice')
  await key('b')
  const title = 'Hearing one instrument'
  const reason = 'Test whether I can sing the part back afterward.'
  const claim = 'Track a trumpet during a symphony. Repeat for another melody.'
  await field('Note title').fill(title)
  await field('Note').fill(claim)
  await field('Why here').fill(reason)
  await field('Note').press('Control+Enter')
  await expect(step).toHaveText(title)

  await key('u')
  const matches = page.getByRole('group', { name: 'Possible links' })
  const target = 'Selective attention'
  // The existing note describes following the drums, then the bass. This
  // passage shares neither a topic nor any distinctive words with it.
  await expect(matches).not.toContainText(target)
  const scan = async () => {
    await button('By meaning').click()
    await expect(matches.getByRole('button').first()).toContainText(target)
  }
  const stats = () => page.evaluate(() => window.scanStats)
  assert.equal((await stats()).reads, 0)
  await scan()
  assert.deepEqual(await stats(), { reads: 1, completed: 1, blocked: 0 })
  await button('Elsewhere').click()
  await page.evaluate(() => {
    window.blockWorkers = true
  })
  await scan()
  assert.deepEqual(await stats(), { reads: 1, completed: 1, blocked: 1 })
  await page.evaluate(() => {
    window.blockWorkers = false
  })
  await button('Describe and link').click()
  await button('depends on').click()
  const why = 'Following a single line requires filtering out other sounds.'
  await page.getByRole('textbox', { name: /Why are these connected/ }).fill(why)
  await button('Save link').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(step).toHaveText(title)
  await key('w')
  const outline = page.getByRole('region', { name: 'Map outline' })
  await expect(outline.locator('[aria-current="step"]')).toContainText(title)
  const synthesis = 'Choose the sound first. Reproduce it after the orchestra stops.'
  await field('Your synthesis').fill(synthesis)
  await expect(page.getByText('Saved in trial', { exact: true })).toBeVisible()
  const bytes = await exportFile()
  const { data } = inspectBackup(bytes)
  const note = data.notes.find((n) => n.title === title)
  const related = data.notes.find((n) => n.title === target)
  const previous = data.notes.find((n) => n.title === 'Retrieval practice')
  assert.equal(note.body, claim)
  assert.deepEqual(note.links.slice().sort(), [previous.id, related.id].sort())
  assert.deepEqual(note.descriptions, [{ to: related.id, label: 'depends on', reason: why }])
  const board = data.boards.find((b) => b.id === 'sample-train')
  assert.equal(board.structure.kind, 'train')
  assert.equal(board.draft, synthesis)
  assert.deepEqual(
    board.structure.steps.filter((s) => s.noteId === note.id).map((s) => s.reason),
    [reason],
  )
  assert(!board.structure.steps.some((s) => s.noteId === related.id))
  assert.deepEqual(await resources(), [])
  await page.reload()
  await ready()
  const fresh = inspectBackup(await exportFile()).data
  assert.equal(fresh.notes.length + 1, data.notes.length)
  assert(!fresh.notes.some((n) => n.id === note.id || n.title === title))
  assert(!fresh.boards.some((b) => b.id === board.id))
  await page.getByLabel('Backup file').setInputFiles({
    name: 'journey.lumen',
    mimeType: 'application/octet-stream',
    buffer: bytes,
  })
  await button('Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  assert(bytes.equals(await exportFile()), 'Map backup changed across restore')
  assert.deepEqual(await resources(), [])
  assert.deepEqual(errors, [])
  console.log(
    name,
    'offline meaning worker and fallback, linked map step, Studio, reset and restore passed.',
  )
} catch (error) {
  if (errors.length) console.error(errors.slice(0, 5))
  throw error
} finally {
  await browser?.close()
  await rm(folder, { recursive: true, force: true })
}
