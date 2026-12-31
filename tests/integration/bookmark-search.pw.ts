import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { blank } from '../../src/seed'
import { pdfFixture } from '../reader/fixtures'
import { dailyTitle, longEpub } from '../reader/longBook'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

test.describe.configure({ timeout: 100_000 })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const area = (p: Page) => p.getByRole('region', { name: 'Reading area' })
const preview = (p: Page) => p.getByRole('region', { name: 'Citation preview' })
const search = (p: Page) => p.getByRole('textbox', { name: 'Search workspace' })
const buoy = 0.2537 // Search displays 25.4%, but must reopen the full saved fraction.
const duplicate = 'Calibrate sensors'

async function restore(page: Page, finishedChart = false) {
  const data = blank()
  const common = { author: 'Lumen Test', page: 1, updated: 1 }
  data.books = [
    {
      ...common,
      id: 'winter',
      title: dailyTitle,
      format: 'epub',
      pages: 2,
      fraction: 0.84,
      opened: 2,
      shelves: ['Field methods', 'Stations'],
      bookmarks: [
        ...Array.from({ length: 40 }, (_, i) => ({
          page: 1,
          fraction: i / 200,
          label: 'Station ' + (i + 1),
        })),
        { page: 1, fraction: buoy, label: 'Test the south buoy' },
        { page: 1, fraction: 0.7, label: duplicate },
      ],
    },
    {
      ...common,
      id: 'charts',
      title: 'Lake charts',
      format: 'pdf',
      pages: 3,
      fraction: 0,
      opened: 3,
      finished: finishedChart,
      shelves: ['Field methods'],
      bookmarks: [{ page: 3, fraction: 0, label: duplicate }],
    },
  ]
  const archive = await exportBackup(data, async (id) => {
    const file = id === 'winter' ? longEpub() : pdfFixture()
    return new Blob([new Uint8Array(file.buffer)], { type: file.mimeType })
  })
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'fieldwork.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(button(page, 'View library')).toBeVisible()
}

async function at(page: Page, fraction: number) {
  await expect(button(page, 'Select text')).toBeEnabled({ timeout: 15_000 })
  await expect
    .poll(() =>
      area(page).evaluate(
        (el, f) => Math.abs(el.scrollTop - (el.scrollHeight - el.clientHeight) * f),
        fraction,
      ),
    )
    .toBeLessThan(1.5)
}

async function saved(page: Page) {
  await button(page, 'Settings').click()
  await expect(button(page, 'Restore backup')).toBeEnabled()
  return (await downloadBackup(page)).data
}

test('a bookmark name recalls an unquoted position without moving Continue reading until Read from here', async ({
  page,
}) => {
  await restore(page)
  const books = page.locator('.read-card').filter({ hasText: /Lake charts|Winter field notes/ })
  await expect(books).toContainText(['Lake charts', '42%'])
  await page.keyboard.press('Control+k')
  await page.keyboard.type('south buoy')
  const hit = page.getByRole('button', { name: /Test the south buoy/ })
  await expect(hit).toContainText('25.4%')
  await expect(hit).toContainText(dailyTitle)
  await page.keyboard.press('Enter')
  await expect(preview(page)).toContainText('Saved at section 1 · 42%')
  await at(page, buoy)
  await expect(area(page)).not.toContainText('south buoy')
  await page.keyboard.press('n')
  await page.getByLabel('Comment', { exact: true }).fill('At the ice edge')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.52))
  await expect(button(page, 'Add bookmark')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(books).toContainText(['Lake charts', '42%'])
  await books.last().click()
  await at(page, 0.84)
  await expect(preview(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'View library')).toBeVisible()

  await page.keyboard.press('Control+k')
  await search(page).fill('bookmark: south buoy')
  await search(page).press('Enter')
  await at(page, buoy)
  await expect(button(page, 'Read from here')).toBeEnabled()
  await page.keyboard.press('Shift+r')
  await expect(preview(page)).toHaveCount(0)
  const data = await saved(page)
  expect(data.books.find((b) => b.id === 'winter')?.fraction).toBeCloseTo(buoy, 3)
  expect(data.notes[0]).toMatchObject({
    role: 'reference',
    body: 'At the ice edge',
    source: { bookId: 'winter', page: 1, quote: '' },
  })
  expect(data.notes[0].source?.fraction).toBeCloseTo(buoy, 3)
})

test.describe('Narrow bookmark search', () => {
  test.use({ hasTouch: true })
  test('duplicate labels resolve by shelf, format and page, including a finished scan', async ({
    page,
  }) => {
    await restore(page, true)
    await page.setViewportSize({ width: 631, height: 740 })
    await button(page, 'Search workspace').tap()
    const dialog = page.getByRole('dialog')
    await expect(button(page, 'Bookmarks')).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
    await page.setViewportSize({ width: 320, height: 650 })
    await dialog.getByLabel('Search in').selectOption({ label: 'Bookmarks' })
    await expect(search(page)).toHaveValue(/^bookmark:/)
    await button(page, 'Next results').tap()
    await expect(dialog).toContainText('41 of 43')
    await expect(dialog.getByRole('button', { name: /Test the south buoy/ })).toBeVisible()
    await search(page).fill('bookmarks: calibrate field methods')
    const matches = dialog.getByRole('button', { name: new RegExp(duplicate) })
    await expect(matches).toHaveCount(2)
    const paper = matches.filter({ hasText: 'Lake charts' })
    const book = matches.filter({ hasText: dailyTitle })
    await expect(paper).toContainText('Page 3')
    await expect(book).toContainText('Section 1')
    await expect(book).toContainText('70%')
    await expect(book).toBeInViewport({ ratio: 1 })
    await expect(paper).toBeInViewport({ ratio: 1 })
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
    await search(page).fill('bookmark: stations calibrate')
    await expect(matches).toHaveCount(1)
    await expect(book).toBeVisible()
    await search(page).fill('bookmark: calibrate pdf')
    await expect(matches).toHaveCount(1)
    await paper.tap()
    await expect(preview(page)).toContainText('Saved at page 1')
    await expect(page.getByLabel('Jump to page')).toHaveValue('3')
    await expect(button(page, 'Read text from scan')).toBeVisible({ timeout: 15_000 })
  })
})

test('Apply it from a bookmark cites only the selected passage and leaves the saved place and queue alone', async ({
  page,
}) => {
  await restore(page)
  await page.keyboard.press('Control+k')
  await search(page).fill('bookmark: calibrate epub')
  await search(page).press('Enter')
  await expect(preview(page)).toBeVisible()
  await at(page, 0.7)
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  const quote = await page.evaluate(() => window.getSelection()?.toString().trim())
  expect(quote).toContain('A patch of open water may absorb more sunlight than adjacent ice.')
  await page.keyboard.press('Shift+f')
  await button(page, 'Apply it').click()
  await page.getByRole('button', { name: /Hide passage/ }).click()
  const answer = page.getByRole('textbox', { name: 'Your explanation' })
  await answer.fill('More open water will absorb more sunlight and speed up melting.')
  await answer.press('Control+Enter')
  await page.keyboard.press('Control+Enter')
  const title = page.getByRole('textbox', { name: 'Reflection title' })
  await title.fill('Predicting late-season melt')
  await title.press('Control+Enter')
  await expect(button(page, 'Predicting late-season melt')).toBeVisible()
  const data = await saved(page)
  expect(data.notes).toHaveLength(2)
  const entry = data.notes.find((n) => n.role === 'reference')!
  expect(entry.source).toMatchObject({ bookId: 'winter', page: 1, quote, entryId: entry.id })
  expect(data.notes.find((n) => n.role !== 'reference')?.source).toEqual(entry.source)
  expect(data.books.find((b) => b.id === 'winter')?.fraction).toBe(0.84)
  expect(data.cards).toHaveLength(0)
  expect(data.logs).toHaveLength(0)
})
