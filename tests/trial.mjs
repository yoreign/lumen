// node tests/trial.mjs [path/to/Lumen-trial.html] [dist]
// Set LUMEN_BROWSER=firefox or webkit to check another installed engine.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { trialOrigin } from './trial-origin.mjs'
import { chromium, firefox, webkit, expect as playwrightExpect } from '@playwright/test'
import { inspectBackup } from './inspect-backup.mjs'
import { serve } from './local-server.mjs'
import { epubFixture, scannedPdf } from './reader/fixtures.ts'

const input = resolve(process.argv[2] || 'release/Lumen-trial.html')
assert(existsSync(input), 'Missing trial file: ' + input)
const name = process.env.LUMEN_BROWSER || 'chromium'
const engine = { chromium, firefox, webkit }[name]
assert(engine?.launch, 'Choose chromium, firefox or webkit')
const executablePath =
  engine === chromium
    ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
    : undefined
const expect = playwrightExpect.configure({ timeout: 20000 })

// Test the same exact file URL before and after the trial, even on browsers
// that isolate storage per path. Never use a real browser profile.
async function nativeState(seed) {
  const result = {}
  for (const [area, key, value] of [
    ['localStorage', 'lumen-opening', 'atlas'],
    ['sessionStorage', 'lumen-tour-v1', '{"id":"idea-1","visited":["studio"]}'],
  ]) {
    try {
      const store = window[area]
      if (seed) store.setItem(key, value)
      result[area] = Object.fromEntries(Object.keys(store).map((k) => [k, store.getItem(k)]))
    } catch (error) {
      if (!['SecurityError', 'QuotaExceededError'].includes(error.name)) throw error
      result[area] = error.name
    }
  }
  try {
    result.database = await new Promise((resolve, reject) => {
      // A future version also catches any accidental attempt to open the
      // native library from the file app, even before it writes anything.
      const request = indexedDB.open('lumen-library', 99)
      request.onupgradeneeded = () => {
        if (!seed) return request.transaction.abort()
        request.result.createObjectStore('control').put('unchanged', 'proof')
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        try {
          const read = db.transaction('control').objectStore('control').get('proof')
          read.onerror = () => reject(read.error)
          read.onsuccess = () => resolve([db.version, [...db.objectStoreNames], read.result])
        } catch (error) {
          reject(error)
        } finally {
          db.close()
        }
      }
    })
  } catch (error) {
    if (!['SecurityError', 'UnknownError', 'InvalidStateError'].includes(error.name)) throw error
    result.database = error.name
  }
  return result
}

async function checkPortable(browser, directory, backup, prompt) {
  const server = await serve(directory)
  const errors = []
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' })
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route(/^https?:/, async (route) => {
      if (route.request().url().startsWith(server.origin)) return route.continue()
      errors.push('Unexpected non-local request')
      await route.abort()
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto(server.origin)
    await button('Settings').click()
    await expect(page.locator('.trial-bar')).toHaveCount(0)
    await page.getByLabel('Backup file').setInputFiles({
      name: 'trial.lumen',
      mimeType: 'application/octet-stream',
      buffer: backup,
    })
    await button('Restore backup').click()
    await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
    await page.reload()
    await button('Settings').click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button('Export backup').click(),
    ])
    const saved = await readFile(await download.path())
    assert(saved.equals(backup), 'Portable export changed after restoring the trial and reloading')
    await page.keyboard.press('Escape')
    await page.keyboard.press('g')
    await page.keyboard.press('c')
    await button('Browse flashcards').click()
    await page.getByRole('textbox', { name: 'Search flashcards' }).fill(prompt)
    await page.getByRole('button').filter({ hasText: prompt }).click()
    await page.getByRole('button', { name: /Recall reader.*p\. 3/ }).click()
    await expect(page.getByText('Citation preview', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Jump to page')).toHaveValue('3')
    await expect(button('Read text from scan')).toBeVisible()
    await page.close()
    assert.deepEqual(errors, [])
    console.log(
      name,
      'portable import, reload and export matched all',
      saved.length,
      'trial backup bytes. The flashcard opened the scan on page 3.',
    )
  } finally {
    await server.stop()
  }
}

const folder = await mkdtemp(join(tmpdir(), 'Lumen trial '))
const local = join(folder, 'Lumen-trial.html')
const control = '<!doctype html><title>Storage control</title>'
const errors = []
let browser
try {
  browser = await engine.launch({ executablePath })
  const context = await browser.newContext({
    offline: true,
    acceptDownloads: true,
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
  })
  context.setDefaultTimeout(30000)
  context.on('weberror', (e) => errors.push(e.error().message.slice(0, 250)))
  // Chromium can report the fixture's blocked SVG onclick during each of
  // two inert template parses. Scope that allowance to this one EPUB.
  let blockedHandlers = 0,
    importingEpub = false
  context.on('console', (msg) => {
    if (msg.type() !== 'error') return
    if (
      engine === chromium &&
      importingEpub &&
      blockedHandlers < 2 &&
      /^Executing inline event handler violates the following Content Security Policy directive .*The action has been blocked\.$/.test(
        msg.text(),
      )
    ) {
      blockedHandlers++
      return
    }
    errors.push(msg.text().slice(0, 500))
  })
  context.on('request', (request) => {
    if (request.isNavigationRequest() && request.url().split('#')[0] === url) return
    if (!/^(blob|data):/.test(request.url()))
      errors.push('Unexpected request: ' + request.url().slice(0, 180))
  })
  await context.route(/^(https?|ftp):/i, (route) => route.abort())
  const url = await trialOrigin(context, local)
  const page = await context.newPage()
  page.on('websocket', (socket) => errors.push('Unexpected socket: ' + socket.url().slice(0, 180)))
  page.on('dialog', async (dialog) => {
    if (dialog.type() !== 'beforeunload') errors.push('Unexpected ' + dialog.type())
    await dialog.accept()
  })
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const heading = (label) => page.getByRole('heading', { name: label, exact: true })
  const key = (value) => page.keyboard.press(value)
  const guide = () => expect(heading('Study guide')).toBeVisible({ timeout: 45000 })
  const backup = async () => {
    const [item] = await Promise.all([page.waitForEvent('download'), button('Export backup').click()])
    assert.match(item.suggestedFilename(), /\.lumen$/)
    return readFile(await item.path())
  }
  const resources = async () => {
    const attempted = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((entry) => !/^(blob|data):/.test(entry.name))
        .map((entry) => entry.name.slice(0, 180)),
    )
    errors.push(...attempted.map((entry) => 'Unexpected resource: ' + entry))
  }

  await writeFile(local, control)
  await page.goto(url)
  const before = await page.evaluate(nativeState, true)
  await copyFile(input, local)
  await page.reload()
  await guide()
  await expect(page.locator('.trial-bar')).toContainText('Temporary trial')
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
  await expect(page.getByLabel('Starting main note')).toHaveValue('idea-0')
  const warned = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  assert.equal(await warned(), false, 'An untouched trial should close quietly')
  await key('n')
  const unfinished = page.getByRole('textbox', { name: 'Note', exact: true })
  await unfinished.fill('My only writing is an unfinished note')
  assert.equal(await warned(), true, 'An open trial draft needs an unload warning')
  await unfinished.press('Escape')
  await expect(page.getByText(/Draft kept until reload/)).toBeVisible()
  assert.equal(await warned(), true, 'A paused trial draft needs an unload warning')
  await button('New').click()
  await page.getByRole('button', { name: /^Resume main note/ }).click()
  await expect(unfinished).toHaveValue('My only writing is an unfinished note')
  await button('Cancel').click()
  assert.equal(await warned(), false, 'Canceling the only draft should clear its warning')
  await button('Backup options').click()
  await expect(heading('Settings')).toBeVisible()
  await expect(button('Updates')).toHaveCount(0)
  await expect(button('Check for updates')).toHaveCount(0)
  await expect(heading('Settings')).toBeVisible()
  await expect(heading('Temporary library')).toBeVisible()
  await expect(button('Enable offline access')).toHaveCount(0)
  await key('Escape')
  const distinct = await page.locator('.tour-art').evaluateAll(async (tiles) => {
    const sources = await Promise.all(
      tiles.map(async (tile) => {
        const url = getComputedStyle(tile).backgroundImage.match(
          /^url\(["']?((?:blob|data):[^"']+)["']?\)$/,
        )?.[1]
        if (!url || !tile.offsetWidth) throw Error('Missing trial illustration')
        const image = new Image()
        image.src = url
        await image.decode()
        if (image.naturalWidth < 100) throw Error('Invalid illustration')
        return url
      }),
    )
    return new Set(sources).size
  })
  assert.equal(distinct, 4)

  await button('Read source').click()
  const reading = page.getByRole('region', { name: 'Reading area' })
  await expect(reading).toContainText('Retrieval practice')
  assert(
    !(await page.evaluate(() => 'target' in (history.state ?? {}))),
    'Citation leaked into trial history',
  )
  await button('Guide').click()
  await guide()
  await key('1')
  await button('Try practice').click()
  await expect(page.getByRole('region', { name: 'Practice', exact: true })).toBeVisible()
  assert(
    !(await page.evaluate(() => 'options' in (history.state ?? {}))),
    'Practice selections in trial history',
  )
  await key('Space')
  await expect(page.getByRole('article')).toContainText('Reconstruct its meaning from memory')
  await key('3')
  await expect(button('Done')).toBeVisible()
  await button('Guide').click()
  await guide()
  await key('2')
  await expect(page.locator('.atlas-panel h1')).toHaveText('Retrieval practice')
  await button('Mind map layout').click()
  await expect(page.locator('.atlas-node').first()).toBeVisible()
  await button('Guide').click()
  await guide()
  await key('3')
  await expect(page.getByRole('heading', { name: /What will you remember/ })).toBeVisible()
  await key('Space')
  await expect(page.getByRole('main')).toContainText('Retrieval practice')
  await button('Guide').click()
  await guide()
  await key('4')
  await expect(page.getByRole('heading', { name: /What makes a memory last/ })).toBeVisible()
  await expect(page.locator('.studio-item').filter({ hasText: 'Retrieval practice' })).toBeVisible()
  await button('Guide').click()
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible()
  await button('Exit guide').click()
  await expect(heading('12 flashcards to review')).toBeVisible()
  await key('r')
  await expect(button('Show answer')).toBeVisible()
  await key('Space')
  await expect(page.getByRole('button', { name: /^Good/ })).toBeVisible()
  await key('3')
  await expect(button('Undo')).toBeEnabled()
  await key('Escape')
  await expect(heading('Desk')).toBeVisible()

  await key('g')
  await key('l')
  await button('Import book').click()
  await button('Try the field guide').click()
  await expect(reading.getByText('Why ice', { exact: true })).toBeVisible()
  const body = 'Lower albedo means more solar energy absorbed by the lake.'
  await expect(button('Select text')).toBeEnabled()
  await key('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await key('Shift+h')
  await expect(page.getByText(/Saved to this book’s reference note/)).toBeVisible()
  await key('n')
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveCount(0)
  const editor = page.getByRole('textbox', { name: 'Comment', exact: true })
  const topic = 'privatetrialsubject'
  await page.getByRole('textbox', { name: 'Topics', exact: true }).fill('#PrivateTrialSubject')
  await editor.fill(body)
  await editor.press('Control+Enter')
  await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
  await button('Margin').click()
  await page.getByRole('button').filter({ hasText: body }).click()
  await expect(page.getByRole('article')).toContainText(body)
  await page
    .getByRole('article')
    .getByRole('button', { name: '#' + topic })
    .click()
  await expect(button('Clear tag')).toBeVisible()
  assert.equal(await page.evaluate(() => location.hash), '#trial')
  assert(!(await page.evaluate(() => JSON.stringify(history.state))).includes(topic))
  await page.goBack()
  await expect(page.getByRole('article')).toContainText(body)
  await page.goForward()
  await expect(button('Clear tag')).toBeVisible()
  await key('g')
  await key('t')
  await guide()
  await button('Backup options').click()
  const buffer = await backup()
  const { version, data, sizes, books } = inspectBackup(buffer)
  assert.equal(version, 9)
  assert.equal(sizes.length, data.books.length)
  assert.equal(data.logs.length, 1)
  assert.equal(data.logs[0].grade, 3)
  const pdf = data.books.findIndex((book) => book.format === 'pdf')
  assert(pdf >= 0)
  assert.equal(books[pdf].subarray(0, 5).toString(), '%PDF-')
  const note = data.notes.find((item) => item.body === body)
  assert.equal(note?.body, body)
  assert.equal(note.role, 'reference')
  assert.equal(note.source.entryId, note.id)
  const marks = data.highlights.filter((h) => h.bookId === data.books[pdf].id)
  assert.equal(marks.length, 1)
  assert.equal(marks[0].entryId, note.id)
  assert.equal(marks[0].id, note.source.highlightId)
  assert.equal(marks[0].quote, note.source.quote)
  assert.deepEqual(note.tags, [topic])
  assert.equal(note.source?.bookId, data.books[pdf].id)
  assert(note.source.quote?.trim(), 'Missing selected passage in backup')
  assert.equal(await warned(), true, 'Saved trial writing still needs an unload warning')
  await resources()

  await page.reload()
  await guide()
  await page.goBack()
  await guide()
  await page.goForward()
  await guide()
  await expect(page.getByText('0 of 4', { exact: true })).toBeVisible()
  await button('Backup options').click()
  const fresh = inspectBackup(await backup()).data
  assert.equal(fresh.notes.length, data.notes.length - 1)
  assert(!fresh.notes.some((item) => item.body === body))
  assert(!fresh.books.some((book) => book.format === 'pdf'))
  assert.equal(fresh.logs.length, 0)
  await page
    .getByLabel('Backup file')
    .setInputFiles({ name: 'trial.lumen', mimeType: 'application/octet-stream', buffer })
  await expect(heading('Restore backup?')).toBeVisible()
  await button('Restore backup').click()
  await expect(heading('Desk')).toBeVisible()
  await button('Backup options').click()
  const saved = await backup()
  const restored = inspectBackup(saved)
  assert.deepEqual(restored.data, data)
  books.forEach((book, i) =>
    assert(book.equals(restored.books[i]), 'Attachment changed: ' + data.books[i].title),
  )
  assert(saved.equals(buffer), 'Trial export changed after restoring the backup')
  // Exercise the actual offline workers under file: URLs. The test EPUB
  // contains a network image and executable markup that must stay inert.
  await key('Escape')
  await key('g')
  await key('c')
  await button('Import or export flashcards').click()
  const panel = page.getByRole('region', { name: 'Flashcard transfer' })
  await panel.getByLabel('Flashcard file').setInputFiles('tests/fixtures/anki/mixed-modern.apkg')
  await expect(panel.getByRole('status')).toHaveText('12 flashcards ready. 0 duplicates skipped.', {
    timeout: 45_000,
  })
  await expect(panel.getByRole('list', { name: 'Skipped flashcards' })).toContainText(
    '2 flashcards skipped',
  )
  await button('Import 12 flashcards').click()
  await expect(page.getByText('12 flashcards imported', { exact: true })).toBeVisible()

  async function openBook(file) {
    await key('g')
    await key('l')
    await button('Import book').click()
    await page.getByLabel('Import book file').setInputFiles(file)
  }
  const illustrated = epubFixture()
  importingEpub = true
  await openBook(illustrated)
  await expect(heading('The clearing')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Embedded image' })).toHaveJSProperty('complete', true)
  await expect(reading.locator('svg circle')).toHaveAttribute('fill', '#888')
  await expect(
    reading.locator(
      'script, iframe, style, a[href], [onerror], [onclick], foreignObject, annotation-xml',
    ),
  ).toHaveCount(0)
  importingEpub = false
  assert.equal(page.url().split('#')[0], url)
  assert(!(await page.title()).includes('external code executed'))
  const scan = await scannedPdf(page)
  await openBook(scan)
  await expect(button('Capture diagram')).toBeEnabled({ timeout: 45_000 })
  await button('Next page').click()
  await button('Next page').click()
  await expect(button('Read text from scan')).toBeVisible()
  await key('s')
  await expect(page.getByRole('group', { name: 'Crop area' })).toBeFocused()
  await key('Enter')
  const recognized = page.getByRole('textbox', { name: 'Check the text' })
  await expect(recognized).toHaveValue(
    /Sunlight warms the lake.\s+Ice reflects light.\s+Water stores heat/i,
    {
      timeout: 90_000,
    },
  )
  const fact = 'Ice reflects light.'
  const prompt = 'What does ice do to incoming light?'
  await recognized.fill(fact)
  await recognized.press('Control+Shift+Enter')
  await expect(page.getByLabel('Back', { exact: true })).toHaveValue(fact)
  await page.getByLabel('Front', { exact: true }).fill(prompt)
  await key('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()

  // Carry the full session across, including both imported books, the Anki
  // deck and the citation made from a corrected line on the scanned page.
  await button('Backup options').click()
  const complete = await backup()
  const mixed = inspectBackup(complete)
  assert.equal(mixed.data.notes.length, data.notes.length + 1)
  assert.deepEqual(mixed.data.logs, data.logs)
  assert.equal(mixed.data.books.length, data.books.length + 2)
  assert.equal(mixed.data.cards.length, data.cards.length + 13)
  assert.equal(mixed.data.cards.filter((card) => card.deck === 'Lab journal::Patterns – Δ').length, 12)
  assert(mixed.books.some((book) => book.equals(illustrated.buffer)))
  const scanIndex = mixed.books.findIndex((book) => book.equals(scan.buffer))
  assert(scanIndex >= 0, 'Missing scanned PDF')
  const captured = mixed.data.cards.find((card) => card.front === prompt)
  assert.equal(captured?.back, fact)
  assert.equal(captured.source?.bookId, mixed.data.books[scanIndex].id)
  assert.equal(captured.source.page, 3)
  assert.equal(captured.source.quote, fact)
  const entry = mixed.data.notes.find((n) => n.id === captured.source.entryId)
  assert.equal(entry?.role, 'reference')
  assert.deepEqual(entry.source, captured.source)
  assert.deepEqual(
    mixed.data.notes.filter((n) => n !== entry),
    data.notes,
  )
  await resources()
  console.log(name, 'offline Anki import, illustrated EPUB and English OCR passed.')

  await writeFile(local, control)
  await page.reload()
  assert.equal(await page.title(), 'Storage control')
  assert.deepEqual(await page.evaluate(nativeState, false), before)
  assert.deepEqual(errors, [])
  if (process.argv[3]) await checkPortable(browser, process.argv[3], complete, prompt)
  console.log(
    name,
    'offline trial passed: 4 modes, EPUB, PDF, reference entries, review, reset, backup and restore.',
  )
  console.log(
    'Native storage guards:',
    Object.entries(before)
      .map(([k, v]) => k + '=' + (typeof v === 'string' ? v : 'unchanged'))
      .join(', '),
  )
} catch (error) {
  if (errors.length) console.error(errors.slice(0, 5))
  throw error
} finally {
  await browser?.close()
  await rm(folder, { recursive: true, force: true })
}
