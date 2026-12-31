// LUMEN_BROWSER=firefox node tests/trial-journey.mjs [path/to/Lumen-trial.html]
// The single-file journey needs neither a server nor an adjacent model file.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { trialOrigin } from './trial-origin.mjs'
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
  const url = await trialOrigin(context, local)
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
  // Follow the printed exercise in the actual single-file edition before
  // starting over for the separate model and backup check.
  {
    await button('Read the passage').click()
    await expect(page.getByRole('region', { name: 'Reading area' })).toContainText(
      'The ease of recognizing',
    )
    await button('See linked main note').click()
    await expect(page.getByRole('article')).toContainText('Cover the diagram')
    await button('Add sample structure note').click()
    await button('Think').waitFor()
    await key('l')
    await expect(page.getByRole('region', { name: 'Note relationships' })).toContainText('Backlink')
    await key('f')
    await field('Your explanation').waitFor()
    await key('Space')
    const explanation = 'Drawing the diagram without labels tests which steps I can reconstruct.'
    await field('Your explanation').fill(explanation)
    await key('Control+Enter')
    await expect(button('Main note')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Add to map')).toBeChecked()
    await page.getByLabel(/Claim title/).fill('A drawing can test recall')
    await page.getByLabel('Also make a flashcard').check()
    await button('Save main note').click()
    await expect(page.getByRole('heading', { name: 'Main note linked to both ideas' })).toBeVisible()
    await key('w')
    await expect(
      page.getByRole('region', { name: 'Map outline' }).locator('[aria-current="step"]'),
    ).toContainText('A drawing can test recall')
    await key('w')
    const draft =
      'Close the book before drawing. Reopen it to label missing steps, then try again tomorrow.'
    await expect(field('Your synthesis')).toBeFocused()
    await field('Your synthesis').fill(draft)
    await key('Control+Enter')
    await expect(field('Review question')).toHaveValue(/recognizing an idea/)
    const short = 'Try drawing the diagram before looking at the book.'
    await field('Review answer').fill(short)
    await button('Save main note and flashcard').click()
    await expect(page.getByRole('article')).toContainText(draft)
    await button('Open source map').click()
    await button('Think').waitFor()
    await key('Shift+R')
    const practice = page.getByRole('region', { name: 'Practice', exact: true })
    await expect(practice).toBeVisible()
    await key('Space')
    await expect(practice).toContainText('Practice leaves your schedule unchanged.')
    await key('3')
    await key('Escape')
    await button('Think').waitFor()
    const { data } = inspectBackup(await exportFile())
    const written = data.boards.find((b) => b.id === 'sample-train')
    assert.equal(written.draft, draft)
    assert.equal(written.structure.steps.length, 7)
    const id = written.structure.steps.at(-1).noteId
    assert.deepEqual(
      data.notes
        .find((n) => n.id === id)
        .links.slice()
        .sort(),
      ['idea-0', 'idea-3'],
    )
    assert(data.cards.some((c) => c.noteId === id && c.back === explanation))
    assert(data.cards.some((c) => c.noteId === written.resultId && c.back === short))
    assert(data.notes.find((n) => n.id === written.resultId).body.includes(draft))
    assert.equal(data.logs.length, 0)
    assert(data.cards.every((c) => !c.schedule))
    assert.deepEqual(await resources(), [])
    await page.reload()
    await ready()
  }
  await page.evaluate(observeModel)
  await key('g')
  await key('a')
  await expect(page.getByRole('heading', { name: 'Maps', exact: true })).toBeVisible()
  await button('Add sample structure note').click()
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
  // The previous thought sets its original placement. Only the separately
  // approved suggestion is an explicit link.
  assert.equal(note.predecessor, previous.id)
  assert.deepEqual(note.links, [related.id])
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
    'printed reading path, paired Flow, practice, offline model, Studio, reset and restore passed.',
  )
} catch (error) {
  if (errors.length) console.error(errors.slice(0, 5))
  throw error
} finally {
  await browser?.close()
  await rm(folder, { recursive: true, force: true })
}
