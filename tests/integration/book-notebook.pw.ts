import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { epubFixture } from '../reader/fixtures'
import { expect, goToDesk, test } from './harness'

test.describe.configure({ timeout: 120_000 })
const systems = 'Living Systems'
const guide = 'Lumen Field Guide · Why ice changes a lake'
const definition = 'Albedo is the fraction of sunlight a surface reflects.'
const question = 'What makes the melting ice example a reinforcing loop?'
const answer =
  'Less ice exposes darker water. Greater absorption warms the water and promotes further melting.'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const panel = (page: Page) => page.getByRole('region', { name: 'Reference note' })
const search = (page: Page) => panel(page).getByRole('searchbox', { name: 'Search reference note' })
const target = (page: Page) =>
  page.evaluate(() => Array.from(CSS.highlights.get('reader-target') || [], (range) => range.toString()))
async function open(page: Page, title: string) {
  await button(
    page,
    page.url().includes('#reader/') ? 'Open reference note' : 'Open reference note for ' + title,
  ).click()
  await expect(panel(page).getByRole('heading', { name: title })).toBeVisible()
}

test('keyboard search limits practice and scheduled review to matching cards', async ({ page }) => {
  await page.goto('/#library')
  await open(page, systems)
  const query = search(page)
  const first = panel(page).getByRole('button', { name: /^Feedback loops/ })
  await expect(query).toBeFocused()
  await expect(button(page, 'All 10')).toHaveAttribute('aria-pressed', 'true')
  await query.press('ArrowDown')
  await expect(first).toBeFocused()
  await page.keyboard.press('j')
  await expect(button(page, question)).toBeFocused()
  await expect(panel(page).getByText(answer)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(panel(page).getByText(answer)).toBeVisible()
  await page.keyboard.press('k')
  await expect(first).toBeFocused()
  await page.keyboard.press('/')
  await expect(query).toBeFocused()
  await query.fill('absent phrase')
  await expect(panel(page).getByRole('heading', { name: 'No matches' })).toBeVisible()
  await query.press('Escape')
  await expect(query).toHaveValue('')
  await button(page, 'Flashcards 5').click()
  await query.fill('greater absorption')
  await expect(button(page, 'Flashcards 1')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Practice 1 flashcard').click()
  await expect(
    page.getByRole('region', { name: 'Practice', exact: true }).getByRole('heading', { name: question }),
  ).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByText('Your review schedule is unchanged.')).toBeVisible()
  await page.keyboard.press('Escape')

  await open(page, systems)
  await expect(button(page, 'Review 5 due flashcards')).toBeVisible()
  await query.fill('reinforcing loop')
  await button(page, 'Review 1 due flashcard').click()
  await expect(
    page.getByRole('region', { name: 'Review', exact: true }).getByRole('heading', { name: question }),
  ).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.keyboard.press('Escape')
  await open(page, systems)
  await expect(button(page, 'Review 4 due flashcards')).toBeVisible()
  await expect(button(page, 'Practice 5 flashcards')).toBeVisible()
  const citation = panel(page)
    .locator('li[data-kind=note]')
    .first()
    .getByRole('button', { name: 'Section 1' })
  const claim = 'In a feedback loop, the result of an action influences what happens next.'
  await citation.click()
  await expect.poll(() => target(page)).toContain(claim)
  await button(page, 'Next section').click()
  await expect(page.getByRole('heading', { name: 'Delays in a system' })).toBeVisible()
  await button(page, 'Margin').click()
  await open(page, systems)
  await citation.click()
  await expect.poll(() => target(page)).toContain(claim)
})

test('narrow night mode keeps controls visible and lets a reader pin and open a note', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await page.setViewportSize({ width: 320, height: 660 })
  await page.goto('/#library')
  await open(page, systems)
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night')
  await expect(button(page, 'Practice 5 flashcards')).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Review 5 due flashcards')).toBeInViewport({ ratio: 1 })
  expect(
    await page
      .locator('.modal, .bn-search, .bn-filters, .bn-list, .bn-footer')
      .evaluateAll((nodes) =>
        nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.className),
      ),
  ).toEqual([])
  await button(page, 'Main notes 5').click()
  await button(page, 'Add main note to Studio').first().click()
  await expect(page.getByRole('region', { name: 'Selected material' })).toContainText('Feedback loops')
  const board = page.getByRole('combobox', { name: 'Board', exact: true })
  if (await board.count()) await board.selectOption('')
  await page.getByLabel('Research question').fill('Which loops reinforce change?')
  await button(page, 'Add to board').click()
  await expect(page.getByText('Added to Studio')).toBeVisible()
  await open(page, systems)
  await panel(page)
    .getByRole('button', { name: /^Feedback loops/ })
    .click()
  await expect(page.getByRole('heading', { name: 'Feedback loops', exact: true })).toBeVisible()
})

test('the PDF notebook exports cited text and returns to both a bookmark and a highlighted passage', async ({
  page,
}) => {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await button(page, 'Try the field guide').click()
  const area = page.getByRole('region', { name: 'Reading area' })
  await expect(area.getByText('Why ice', { exact: true })).toBeVisible({ timeout: 20_000 })
  await button(page, 'Margin').click()
  await open(page, guide)
  await expect(
    panel(page).getByRole('heading', { name: 'Start a reference note as you read' }),
  ).toBeVisible()
  await button(page, 'Open book').click()
  await button(page, 'Close panel').click()
  await button(page, 'Next page').click()
  const phrase = area.getByText(definition, { exact: true })
  await expect(phrase).toBeVisible({ timeout: 15_000 })
  await expect(button(page, 'Capture diagram')).toBeEnabled()
  const canvas = area.locator('.reader-body canvas')
  const fullWidth = await canvas.evaluate((el) => el.clientWidth)
  expect(fullWidth).toBeGreaterThan(0)
  await phrase.scrollIntoViewIfNeeded()
  await phrase.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('Shift+h')
  await expect(page.getByText(/Saved to this book’s reference note/)).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByLabel('Comment', { exact: true })).toBeFocused()
  await page.getByRole('dialog').getByLabel('Topics', { exact: true }).fill('#reflection #light')
  await page
    .getByLabel('Comment', { exact: true })
    .fill('Fraction reflected. <img src="example"> ![label](remote)')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
  await button(page, 'Margin').click()
  await page.locator('.reader-quote').getByRole('button', { name: 'Create flashcard' }).click()
  await page.getByLabel('Front', { exact: true }).fill('What is an albedo of one?')
  await page.getByLabel('Back', { exact: true }).fill('A perfect reflector.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await button(page, 'Close panel').click()
  // Closing the margin re-renders the wider PDF and restores the previous reading position.
  await expect.poll(() => canvas.evaluate((el) => el.clientWidth)).toBe(fullWidth)
  await expect(button(page, 'Add bookmark')).toBeEnabled()
  const savedFraction = await area.evaluate((el) => {
    const travel = el.scrollHeight - el.clientHeight
    el.scrollTop = travel * 0.55
    return el.scrollTop / travel
  })
  await page.keyboard.press('b')
  expect(savedFraction).toBeCloseTo(0.55, 2)
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  await button(page, 'Next page').click()
  await expect(area.getByText('Where do the watts go?')).toBeVisible()
  await button(page, 'Margin').click()
  await open(page, guide)
  await expect(button(page, 'Reference entries 1')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'All 3').click()
  await expect(button(page, 'Review 1 due flashcard')).toBeVisible()
  await button(page, 'Add reference entry to Studio').click()
  await expect(page.getByRole('region', { name: 'Selected material' })).toContainText(definition)
  await page.keyboard.press('Escape')
  await open(page, guide)
  await button(page, 'Bookmarks 1').click()

  // Export is book-wide even with a filter applied. Keep Markdown inert.
  const download = page.waitForEvent('download')
  await button(page, 'Download reading log').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.md$/)
  const log = await readFile(await file.path(), 'utf8')
  expect(log).toContain('# ' + guide)
  expect(log).toContain('## Page 2')
  expect(log).toContain('> ' + definition)
  expect(log).toContain('### Reference entry\n\n> ' + definition)
  expect(log).toContain('#reflection #light')
  expect(log.split('> ' + definition)).toHaveLength(2)
  expect(log).toContain('Bookmark · 55%')
  expect(log).toContain('&lt;img')
  expect(log).not.toContain('![label]')
  expect(log).not.toContain('perfect reflector')
  // Notebook narrows the PDF. The new scroll position can land between CSS pixels.
  async function expectBookmark() {
    await expect(button(page, 'Capture diagram')).toBeEnabled()
    await expect
      .poll(() =>
        area.evaluate((el, fraction) => {
          const travel = el.scrollHeight - el.clientHeight
          return travel > 0 ? Math.abs(el.scrollTop - fraction * travel) : Infinity
        }, savedFraction),
      )
      .toBeLessThan(1)
    await expect(button(page, 'Remove bookmark')).toBeVisible()
  }
  await panel(page).getByRole('listitem').getByRole('button').click()
  await expect(phrase).toBeVisible()
  await expectBookmark()

  // Opening the same bookmark after scrolling away is a new navigation.
  await area.evaluate((el) => (el.scrollTop = 0))
  await expect(button(page, 'Add bookmark')).toBeVisible()
  await open(page, guide)
  await button(page, 'Bookmarks 1').click()
  await panel(page).getByRole('listitem').getByRole('button').click()
  await expectBookmark()
  // The physical position at keypress must remove the original, never add a duplicate.
  await page.keyboard.press('b')
  await expect(button(page, 'Add bookmark')).toBeVisible()
  await open(page, guide)
  await expect(button(page, 'Bookmarks 0')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto('/#library')
  await open(page, guide)
  await panel(page)
    .getByRole('listitem')
    .filter({ hasText: definition })
    .getByRole('button', { name: 'Page 2' })
    .click()
  await expect.poll(() => target(page)).toContain(definition)
})

test('long notebooks include indirect card citations once and skip suspended and buried cards in study', async ({
  page,
}) => {
  const created = Date.now() - 60_000
  const note = {
    id: 'observations',
    title: 'Dusk',
    body: 'When do the stars appear?',
    tags: ['Sky'],
    links: [],
    source: { bookId: 'field-notes', page: 1, quote: 'Stars are visible after dusk.' },
    created,
    updated: created,
  }
  const backup = await exportBackup(
    {
      notes: [note],
      books: [
        {
          id: 'field-notes',
          title: 'Field Notes',
          author: 'Lumen Test',
          format: 'epub',
          pages: 2,
          page: 2,
          fraction: 0,
          updated: created,
        },
      ],
      cards: Array.from({ length: 60 }, (_, n) => ({
        id: 'question-' + n,
        deck: 'Sky',
        front: 'Synthetic question ' + (n + 1),
        back: 'Answer ' + (n + 1),
        created,
        updated: created,
        due: created,
        noteId: note.id,
        suspended: n === 0,
        buriedUntil: n === 1 ? created + 86_400_000 : undefined,
        source: n === 2 ? note.source : undefined,
      })),
      logs: [],
      highlights: [],
      positions: {},
    },
    async () => new Blob([new Uint8Array(epubFixture().buffer)]),
  )
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'local.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button(page, 'View library').click()
  await expect(button(page, 'Open reference note for Field Notes')).toBeVisible()
  await page.keyboard.press('b')
  await button(page, 'Flashcards 60').click()
  await expect(button(page, 'Practice 58 flashcards')).toBeVisible()
  await expect(button(page, 'Review 58 due flashcards')).toBeVisible()
  await expect(panel(page).getByRole('listitem')).toHaveCount(24)
  await button(page, 'Synthetic question 24').focus()
  await page.keyboard.press('j')
  await expect(button(page, 'Synthetic question 25')).toBeFocused()
  await expect(panel(page).getByText('25–48 of 60')).toBeVisible()
  await page.keyboard.press('k')
  await expect(button(page, 'Synthetic question 24')).toBeFocused()
  await button(page, 'Next results').click()
  await button(page, 'Next results').click()
  await expect(panel(page).getByRole('listitem')).toHaveCount(12)
  await search(page).fill('question 60')
  await expect(panel(page).getByRole('listitem')).toHaveCount(1)
  await button(page, 'Section 1').click()
  await expect.poll(() => target(page)).toContain(note.source.quote)
})

test('a shelf search opens the exact reference entry beyond the first page, even among page-only comments', async ({
  page,
}) => {
  const created = Date.now() - 60_000
  const book = {
    id: 'field-notes',
    title: 'Field Notes',
    author: 'Lumen Test',
    format: 'epub' as const,
    pages: 2,
    page: 2,
    fraction: 0,
    updated: created,
  }
  const notes = Array.from({ length: 30 }, (_, i) => ({
    id: 'entry-' + i,
    role: 'reference' as const,
    title: 'Observation ' + i,
    body: 'Night observation number ' + i,
    source: { entryId: 'entry-' + i, bookId: book.id, page: 2, quote: '', fraction: i / 30 },
    created,
    updated: created,
    links: [],
    tags: [],
  }))
  const backup = await exportBackup(
    { books: [book], notes, cards: [], logs: [], highlights: [], positions: {} },
    async () => new Blob([new Uint8Array(epubFixture().buffer)]),
  )
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'entries.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await button(page, 'Reference notes').click()
  await page.getByRole('searchbox', { name: 'Search reference notes' }).fill(notes[27].body)
  await page
    .locator('.reference-matches')
    .getByRole('button', { name: /Night observation number 27/ })
    .click()
  await expect(panel(page).getByText('25–30 of 30')).toBeVisible()
  const target = panel(page)
    .getByRole('listitem')
    .filter({ hasText: notes[27].body })
    .locator('[data-bn-open]')
  await expect(target).toBeFocused()
  await expect(target).toHaveAttribute('aria-expanded', 'true')
  await expect(target).toBeInViewport()
})
