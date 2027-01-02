import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { expect, openWorkspace, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const actions = (page: Page) => page.getByRole('group', { name: 'Passage actions' })
const preview = (page: Page, count = 2) =>
  page.getByRole('group', { name: count + ' passages in one reference entry' })
const lines = (page: Page) => page.locator('.reader-joined-lines > div')
const ready = (page: Page) => expect(button(page, 'Select text')).toBeEnabled()
const quote = 'Stars … after dusk.'
const painted = (page: Page, name: string) =>
  page.evaluate(
    (key) => Array.from(CSS.highlights.get('reader-' + key) ?? [], (r) => r.toString()),
    name,
  )
async function read(page: Page, file = epubFixture()) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await ready(page)
}

async function select(page: Page, words: string) {
  await page.locator('.reader-body').evaluate((body, words) => {
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.textContent!.indexOf(words)
      if (i < 0) continue
      const selection = window.getSelection()!
      selection.setBaseAndExtent(n, i, n, i + words.length)
      return
    }
    throw new Error('Missing test passage: ' + words)
  }, words)
  await expect(actions(page)).toBeVisible()
}
async function clickPaint(page: Page, name: string, index = 0) {
  const { x, y } = await page.evaluate(
    ({ name, index }) => {
      const range = Array.from(CSS.highlights.get('reader-' + name)!)[index] as Range
      const rect = range.getClientRects()[0]
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    },
    { name, index },
  )
  await page.mouse.click(x, y)
}

test('two phrases in one line share a comment, stay distinct in recall and survive a backup restore', async ({
  page,
}) => {
  await read(page)
  const url = page.url()
  await select(page, 'after dusk.')
  await button(page, 'Join passages').click()
  await expect.poll(() => painted(page, 'held')).toEqual(['after dusk.'])
  await select(page, 'Stars')
  await expect(preview(page)).toContainText('Stars…after dusk.')
  await button(page, 'Underline').click()
  await expect(button(page, 'Highlight in yellow')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Join passages')).toBeVisible()
  const { violations } = await new AxeBuilder({ page })
    .include('.reader-actions')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations).toEqual([])
  for (const color of ['yellow', 'green', 'red', 'blue']) {
    await button(page, 'Highlight in ' + color).click()
    await expect.poll(() => painted(page, 'underline-' + color)).toEqual(['Stars', 'after dusk.'])
    await expect(lines(page)).toHaveAttribute('data-highlight', color)
  }
  await page.keyboard.press('Shift+h')
  await expect.poll(() => painted(page, 'blue')).toEqual(['Stars', 'after dusk.'])
  await page.keyboard.press('u')
  await page.keyboard.press('Escape')
  // The omitted words have no mark and keep the original text flow.
  await page.getByText('visible after dusk.', { exact: true }).click({ position: { x: 8, y: 6 } })
  await expect(actions(page)).toHaveCount(0)
  await page.keyboard.press('r')
  await expect.poll(() => painted(page, 'mask')).toEqual(['Stars', 'after dusk.'])
  await expect(lines(page)).toHaveCount(0)
  await clickPaint(page, 'mask', 1)
  await expect.poll(() => painted(page, 'mask')).toEqual([])
  await clickPaint(page, 'underline-blue')
  await expect(preview(page)).toBeVisible()
  await button(page, 'Flag for Inbox').click()
  await page.keyboard.press('Escape')
  await clickPaint(page, 'underline-blue', 1)
  await expect(button(page, 'Remove flag')).toBeVisible()
  await button(page, 'Add comment').click()
  await expect(page.getByRole('form', { name: 'Margin comment' })).toContainText(quote)
  await page.getByRole('textbox', { name: 'Margin comment', exact: true }).fill('Only the endpoints')
  await button(page, 'Save comment').click()
  const row = page.locator('.reader-quote')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText(quote)
  await expect(row).toHaveAttribute('data-style', 'underline')
  const id = await row.getAttribute('data-entry-id')
  await row.locator('.reader-linked').click()
  await expect(page.getByRole('article').locator('.source-quote p')).toHaveText(quote)
  await openWorkspace(page, 'Library')
  await expect(page).toHaveURL(url)
  await ready(page)
  await button(page, 'Settings').click()
  const { data, file } = await downloadBackup(page)
  expect(file.buffer.subarray(0, 9).toString()).toBe('LUMEN-10\n')
  expect(data.highlights).toHaveLength(1)
  const [mark] = data.highlights
  expect(mark).toMatchObject({ color: 'blue', style: 'underline', quote, entryId: id })
  const notes = data.notes.filter((n) => n.source?.highlightId === mark.id)
  expect(notes).toHaveLength(1)
  expect(notes[0]).toMatchObject({
    flagged: true,
    body: 'Only the endpoints',
    id,
    source: { parts: mark.parts, quote },
  })
  await page.getByLabel('Backup file').setInputFiles(file)
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto(url)
  await ready(page)
  await expect.poll(() => painted(page, 'underline-blue')).toEqual(['Stars', 'after dusk.'])
  await button(page, 'Margin').click()
  await expect(row).toHaveAttribute('data-entry-id', id!)
  await button(page, 'Review removal of reference entry').click()
  await button(page, 'Hide highlight color').click()
  await expect(lines(page)).toHaveCount(0)
  await expect.poll(() => painted(page, 'underline-blue')).toEqual([])
  await button(page, 'Show highlight color').click()
  await expect(lines(page)).toHaveCount(1)
  await button(page, 'Review removal of reference entry').click()
  await button(page, 'Delete reference entry and highlight').click()
  await expect(lines(page)).toHaveCount(0)
  await expect(row).toHaveCount(0)
})

test('joining two sentences leaves both visible before and after the toolbar reflows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1432, height: 840 })
  await page.goto('/#reader/guide-1')
  await ready(page)
  await page.keyboard.press('h')
  await expect(page.getByRole('heading', { name: 'Feedback loops' })).toBeVisible()
  await ready(page)
  const first = 'As ice melts, darker water absorbs more sunlight.'
  const second = 'A reinforcing loop amplifies change in either direction.'
  await select(page, first)
  await page.keyboard.press('+')
  await select(page, second)
  await expect(preview(page)).toBeVisible()
  async function unobstructed() {
    return page.locator('.reader-actions').evaluate((el) => {
      const toolbar = el.getBoundingClientRect()
      const ranges = CSS.highlights.get('reader-blue') ?? [
        ...Array.from(CSS.highlights.get('reader-held') ?? []),
        window.getSelection()?.getRangeAt(0),
      ]
      const rects = Array.from(ranges, (r) => (r as Range).getBoundingClientRect())
      return rects.length === 2 && rects.every((r) => r.bottom <= toolbar.top || r.top >= toolbar.bottom)
    })
  }
  await expect.poll(unobstructed).toBe(true)
  await button(page, 'Highlight in blue').click()
  await expect.poll(() => painted(page, 'blue')).toEqual([first, second])
  await expect.poll(unobstructed).toBe(true)
  await page.keyboard.press('Escape')
  await clickPaint(page, 'blue', 1)
  await expect(preview(page)).toBeVisible()
  await expect.poll(unobstructed).toBe(true)
})

test('dragged excerpts share one stable citation in a main note and a flashcard', async ({ page }) => {
  await read(page)
  // Exercise native selectionchange and pointer events, including the gap
  // between the two selections. Each phrase fits on one line of this EPUB.
  async function drag(words: string) {
    const { left, right, y } = await page.locator('.reader-body').evaluate((body, words) => {
      const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.textContent!.indexOf(words)
        if (i < 0) continue
        const range = document.createRange()
        range.setStart(n, i)
        range.setEnd(n, i + words.length)
        const { left, right, top, height } = range.getBoundingClientRect()
        return { left: left + 1, right: right - 1, y: top + height / 2 }
      }
      throw new Error('Missing test passage: ' + words)
    }, words)
    await page.mouse.move(left, y)
    await page.mouse.down()
    await page.mouse.move(right, y, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe(words)
    await expect(actions(page)).toBeVisible()
  }
  await drag('Stars')
  await button(page, 'Join passages').click()
  await drag('after dusk.')
  await button(page, 'Highlight in blue').click()
  await expect.poll(() => painted(page, 'blue')).toEqual(['Stars', 'after dusk.'])
  await page.keyboard.press('Shift+l')
  const title = 'Feedback loops'
  const search = page.getByRole('combobox', { name: 'Find a main note by title' })
  await expect(page.getByRole('dialog')).toContainText(quote)
  await search.fill(title)
  await search.press('Enter')
  await button(page, 'Attach citation').click()
  await expect(page.getByText('Citation added', { exact: true })).toBeVisible()
  await clickPaint(page, 'blue', 1)
  await actions(page).getByRole('button', { name: 'Create flashcard' }).click()
  const question = 'When can I see the stars?'
  await expect(page.getByRole('textbox', { name: 'Back', exact: true })).toHaveValue(quote)
  const front = page.getByRole('textbox', { name: 'Front', exact: true })
  await front.fill(question)
  await front.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await clickPaint(page, 'blue')
  await button(page, 'Join passages').click()
  await expect(page.getByText(/This entry is already linked/)).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  const [{ id: highlightId, entryId, parts }] = data.highlights
  expect(parts?.map((part) => part.quote)).toEqual(['Stars', 'after dusk.'])
  const source = { highlightId, entryId, parts, quote }
  expect(data.notes.find((note) => note.id === entryId)?.source).toMatchObject(source)
  expect(data.notes.find((note) => note.title === title)?.sources).toContainEqual(
    expect.objectContaining(source),
  )
  expect(data.cards.find((card) => card.front === question)?.source).toMatchObject(source)
})

test('two links on one line use separate margin symbols and focus only their own words', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await read(page)
  for (const [first, second, color] of [
    ['Stars', 'after', 'yellow'],
    ['are', 'dusk.', 'red'],
  ]) {
    await select(page, first)
    await page.keyboard.press('+')
    await select(page, second)
    await button(page, 'Highlight in ' + color).click()
    await expect.poll(() => painted(page, 'joined')).toEqual([first, second])
    await page.keyboard.press('Escape')
  }
  await expect(lines(page)).toHaveCount(2)
  const [one, two] = await lines(page).evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().left),
  )
  expect(Math.abs(one - two)).toBeGreaterThanOrEqual(16)
  await clickPaint(page, 'yellow', 1)
  await expect.poll(() => painted(page, 'joined')).toEqual(['Stars', 'after'])
  await expect(preview(page)).toContainText('Stars…after')
  await page.keyboard.press('Escape')
  await clickPaint(page, 'red')
  await expect.poll(() => painted(page, 'joined')).toEqual(['are', 'dusk.'])
})

test('an overlapping selection can be corrected, undone or canceled without creating a mark', async ({
  page,
}) => {
  await read(page)
  await select(page, 'Stars are')
  await page.keyboard.press('+')
  await select(page, 'Stars')
  await expect(button(page, 'Highlight')).toBeDisabled()
  await expect(page.getByText(/without overlapping/)).toBeVisible()
  await page.keyboard.press('Shift+h')
  await expect(button(page, 'Hide highlights')).toHaveCount(0)
  await select(page, 'visible')
  await button(page, 'Add another passage').click()
  await expect.poll(() => painted(page, 'held')).toEqual(['Stars are', 'visible'])
  await button(page, 'Remove last held passage').click()
  await expect.poll(() => painted(page, 'held')).toEqual(['Stars are'])
  await page.keyboard.press('Escape')
  await expect.poll(() => painted(page, 'held')).toEqual([])
  await expect(button(page, 'Hide highlights')).toHaveCount(0)
  await expect(button(page, 'Select text')).toBeVisible()
})

test('a three-part PDF mark spans pages, skips the gap and navigates to each piece after reload', async ({
  page,
}) => {
  await read(page, pdfFixture())
  await select(page, 'First page')
  await page.keyboard.press('+')
  await select(page, 'landmarks.')
  await page.keyboard.press('+')
  await page.keyboard.press('l')
  await expect(page.getByLabel('Jump to page')).toHaveValue('2')
  await ready(page)
  await page.keyboard.press('s')
  await expect(preview(page, 3)).toBeVisible()
  await button(page, 'Highlight in red').click()
  const last = 'Another chance to remember.'
  await expect.poll(() => painted(page, 'red')).toEqual([last])
  await expect(lines(page)).toHaveCount(1)
  await page.reload()
  await ready(page)
  await expect.poll(() => painted(page, 'red')).toEqual([last])
  await clickPaint(page, 'red')
  await button(page, 'Go to passage 2 · landmarks.').click()
  await expect(page.getByLabel('Jump to page')).toHaveValue('1')
  await expect.poll(() => painted(page, 'red')).toEqual(['First page', 'landmarks.'])
  await expect.poll(() => painted(page, 'target')).toEqual(['landmarks.'])
  await clickPaint(page, 'red', 0)
  await page.keyboard.press('u')
  await button(page, 'Go to passage 3 · ' + last).click()
  await expect.poll(() => painted(page, 'underline-red')).toEqual([last])
  await button(page, 'Margin').click()
  await expect(page.locator('.reader-quote')).toContainText('Pages 1, 2 · 3 passages')
  await expect(page.locator('.reader-quote')).toContainText('First page … landmarks. … ' + last)
})

test('joining an earlier page to a saved PDF comment preserves the entry and its flag', async ({
  page,
}) => {
  await read(page, pdfFixture())
  await page.keyboard.press('l')
  await expect(page.getByLabel('Jump to page')).toHaveValue('2')
  await ready(page)
  const canvas = page.locator('.reader-body canvas')
  const fullWidth = await canvas.evaluate((el) => el.clientWidth)
  await select(page, 'Another chance')
  await button(page, 'Highlight in blue').click()
  await button(page, 'Flag for Inbox').click()
  await button(page, 'Add comment').click()
  const comment = page.getByRole('textbox', { name: 'Margin comment', exact: true })
  await comment.fill('Connect this to the introduction')
  await comment.press('Control+Enter')
  const row = page.locator('.reader-quote')
  await expect(row).toContainText('Connect this to the introduction')
  const id = await row.getAttribute('data-entry-id')
  await button(page, 'Margin').click()
  // Closing the margin replaces the PDF canvas and its text layer.
  await expect.poll(() => canvas.evaluate((el) => el.clientWidth)).toBe(fullWidth)
  await ready(page)
  await expect.poll(() => painted(page, 'blue')).toEqual(['Another chance'])
  await clickPaint(page, 'blue')
  await button(page, 'Join passages').click()
  await page.keyboard.press('h')
  await expect(page.getByLabel('Jump to page')).toHaveValue('1')
  await ready(page)
  await select(page, 'First page')
  await button(page, 'Underline').click()
  await expect.poll(() => painted(page, 'underline-blue')).toEqual(['First page'])
  await expect(button(page, 'Remove flag')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Margin').click()
  await expect(row).toHaveCount(1)
  await expect(row).toHaveAttribute('data-entry-id', id!)
  await expect(row).toContainText('First page … Another chance')
  await expect(row).toContainText('Connect this to the introduction')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  expect(data.highlights[0]).toMatchObject({
    entryId: id,
    page: 1,
    quote: 'First page … Another chance',
  })
})

test('adding an excerpt to a flagged highlight keeps the original entry', async ({ page }) => {
  await read(page)
  await select(page, 'Stars')
  await button(page, 'Highlight in green').click()
  await button(page, 'Flag for Inbox').click()
  await page.keyboard.press('Escape')
  await select(page, 'Stars')
  await button(page, 'Join passages').click()
  await select(page, 'after dusk.')
  await page.keyboard.press('+')
  await button(page, 'Save joined passages').click()
  await expect(button(page, 'Remove flag')).toBeVisible()
  await expect.poll(() => painted(page, 'green')).toEqual(['Stars', 'after dusk.'])
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.highlights).toHaveLength(1)
  expect(data.highlights[0]).toMatchObject({ quote, color: 'green' })
  expect(data.notes.filter((n) => n.source?.bookId === data.highlights[0].bookId)).toHaveLength(1)
})

test.describe('Touch', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } })
  for (const [width, height] of [
    [320, 568],
    [640, 320],
    [375, 667],
  ])
    test(
      'saving halfway down an EPUB keeps the controls on screen at ' + width + '×' + height,
      async ({ page }) => {
        await page.setViewportSize({ width, height })
        await page.goto('/#reader/guide-0')
        await button(page, 'Select text').tap()
        await button(page, 'Next passage').tap()
        await button(page, 'Join passages').tap()
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('ArrowDown')
        await expect(preview(page)).toBeInViewport({ ratio: 1 })
        await button(page, 'Underline').tap()
        await expect(button(page, 'Add comment')).toBeInViewport({ ratio: 1 })
        await expect
          .poll(() => page.locator('.reader-scroll').evaluate((el) => el.scrollTop))
          .toBeGreaterThan(0)
        await button(page, 'Marked, change highlight color').tap()
        await button(page, 'Highlight in red').tap()
        await expect.poll(async () => (await painted(page, 'underline-red')).length).toBe(2)
        await expect(button(page, 'Add comment')).toBeInViewport({ ratio: 1 })
        await page.locator('.reader-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
        await expect(actions(page)).toHaveCount(0)
      },
    )

  test('hold and join two passages, then underline, recolor and edit on a narrow phone', async ({
    page,
  }) => {
    await page.goto('/#reader/guide-0')
    await button(page, 'Select text').tap()
    await button(page, 'Join passages').tap()
    const target = page.locator('.reader-body p').first()
    await target.tap({ position: { x: 20, y: 12 } })
    await expect(preview(page)).toBeInViewport({ ratio: 1 })
    await button(page, 'Underline').tap()
    await expect(preview(page)).toBeInViewport({ ratio: 1 })
    await button(page, 'Marked, change highlight color').tap()
    await expect(button(page, 'Highlight in blue')).toBeInViewport({ ratio: 1 })
    await button(page, 'Highlight in blue').tap()
    await expect.poll(async () => (await painted(page, 'underline-blue')).length).toBe(2)
    for (const name of [
      'Go to passage 1 · Fluency and familiarity',
      'Go to passage 2 · The ease of recognizing a sentence can mislead you about your ability to explain it.',
      'Add comment',
      'Marked, change highlight color',
      'Highlight',
      'Join passages',
    ])
      await expect(button(page, name)).toBeInViewport({ ratio: 1 })
    expect(await page.locator('.reader-actions').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0,
    )
    await button(page, 'Add comment').tap()
    await expect(page.getByRole('form', { name: 'Margin comment' })).toContainText(
      'Fluency and familiarity … The ease of recognizing',
    )
  })
})
