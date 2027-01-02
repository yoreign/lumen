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
    .withTags(['wcag2a', 'wcag2aa'])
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
  await button(page, 'Go to passage 2').click()
  await expect(page.getByLabel('Jump to page')).toHaveValue('1')
  await expect.poll(() => painted(page, 'red')).toEqual(['First page', 'landmarks.'])
  await expect.poll(() => painted(page, 'target')).toEqual(['landmarks.'])
  await clickPaint(page, 'red', 0)
  await page.keyboard.press('u')
  await button(page, 'Go to passage 3').click()
  await expect.poll(() => painted(page, 'underline-red')).toEqual([last])
  await button(page, 'Margin').click()
  await expect(page.locator('.reader-quote')).toContainText('Pages 1, 2 · 3 passages')
  await expect(page.locator('.reader-quote')).toContainText('First page … landmarks. … ' + last)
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
    await button(page, 'Change highlight color').tap()
    await expect(button(page, 'Highlight in blue')).toBeInViewport({ ratio: 1 })
    await button(page, 'Highlight in blue').tap()
    await expect.poll(async () => (await painted(page, 'underline-blue')).length).toBe(2)
    for (const name of [
      'Go to passage 1',
      'Go to passage 2',
      'Add comment',
      'Change highlight color',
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
