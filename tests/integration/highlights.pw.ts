import { AxeBuilder } from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { indexNotes } from '../../src/links'
import { seed } from '../../src/seed'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { rejectWrite, withBlockedWrite } from './blocked'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.describe.configure({ timeout: 120_000 })
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const quote = (p: Page) => p.locator('.passage-focus blockquote')
const textArea = (p: Page) => p.getByRole('region', { name: 'Reading area' })
const modal = (p: Page) => p.getByRole('dialog')
const definition = 'Letters become landmarks.'
const stars = 'Stars are visible after dusk.'
const title = 'Patterns in the dark'
const question = 'What becomes a landmark?'

async function mark(p: Page, text: Locator) {
  await expect(text).toBeVisible()
  await text.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await expect(p.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await p.keyboard.press('Shift+h')
  await expect(p.getByText('Saved to this book’s reference note')).toBeVisible()
}

async function restore(p: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await btn(p, 'Settings').click()
  await p.getByLabel('Backup file').setInputFiles(file)
  await expect(modal(p).getByRole('heading', { name: /Restore backup/ })).toBeVisible()
  await btn(p, 'Restore backup').click()
  await btn(p, 'View library').click()
}

async function library(p: Page, total = 2) {
  const { data, files } = seed()
  const original = data.books[0]
  const books = Array.from({ length: total }, (_, i) => ({
    ...original,
    id: 'source-' + i,
    title: 'Volume ' + (i + 1),
    author: i % 2 ? 'East' : 'West',
  }))
  const highlights = books.map((b, i) => ({
    id: 'mark-' + i,
    bookId: b.id,
    quote: i === total - 1 ? 'Long passage '.repeat(85).trim() : 'Sentence ' + (i + 1),
    color: 'mint',
    page: 1,
    start: 0,
    end: 10,
  }))
  const backup = await exportBackup(
    { ...data, books, highlights, notes: [], cards: [], boards: [] },
    async () => files[original.id],
  )
  await p.goto('/')
  await restore(p, {
    name: 'highlights.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await expect(btn(p, 'Highlights ' + total)).toBeVisible()
}

test('two books, two pins, a linked note and a card keep exact sources and reading positions across restore', async ({
  page: p,
}) => {
  await p.goto('/#library')
  await btn(p, 'Import book').click()
  await p.getByLabel('Import book file').setInputFiles([pdfFixture(), epubFixture()])
  const shelf = modal(p).getByLabel('Shelf Optional')
  await shelf.fill('Field studies')
  await btn(p, 'Add 2 books').click()
  await p.getByRole('button', { name: 'Field studies 2' }).click()
  const area = textArea(p)
  await p.locator('.library-open').filter({ hasText: 'Recall reader' }).click()
  await expect(btn(p, 'Capture diagram')).toBeEnabled()
  await mark(p, area.getByText(definition))
  await btn(p, 'Next page').click()
  await expect(area.getByText('Another chance to remember.')).toBeVisible()
  await btn(p, 'Close reader').click()
  await p.locator('.library-open').filter({ hasText: 'Field Notes' }).click()
  await mark(p, area.locator('p').first())
  await btn(p, 'Next section').click()
  await expect(area.getByRole('heading', { name: 'After dark' })).toBeVisible()
  await btn(p, 'Close reader').click()
  await expect(btn(p, 'Highlights 2')).toBeVisible()
  await p.keyboard.press('h')
  await expect(p.getByText('Field studies · 2 books')).toBeVisible()
  await expect(quote(p)).toHaveText(stars)
  await p.keyboard.press('j')
  await expect(quote(p)).toHaveText(definition)
  await p.keyboard.press('k')
  await expect(quote(p)).toHaveText(stars)
  await p.keyboard.press('/')
  const input = p.getByLabel('Search highlights')
  await input.fill('DUSK')
  await input.press('Enter')
  await p.keyboard.press('Enter')
  await expect(btn(p, 'Read from here')).toBeVisible()
  await expect(area.locator('p').first()).toHaveText(stars)
  await btn(p, 'Close reader').click()
  await expect(input).toHaveValue('DUSK')
  await expect(quote(p)).toHaveText(stars)
  await p.keyboard.press('/')
  await input.press('Escape')
  await p.keyboard.press('p')
  await expect(p.getByRole('region', { name: 'Selected material' })).toContainText(stars)
  await btn(p, 'Add to board').click()
  const board = btn(p, 'Open board What makes a memory last?')
  await expect(board).toBeVisible()
  await expect(btn(p, 'No main note or flashcard 2')).toBeVisible()
  await p.keyboard.press('n')
  await expect(modal(p).locator('.source-snippet')).toHaveText(stars)
  await p.getByLabel('Note title').fill(title)
  await p
    .getByLabel('Note', { exact: true })
    .fill('Darker skies make bright stars easier to see. [[Retrieval practice]]')
  await p.keyboard.press('Control+Enter')
  await expect(quote(p)).toHaveText(definition)
  await expect(board).not.toBeVisible()
  await p.keyboard.press('p')
  await btn(p, 'Add to board').click()
  await expect(board).toBeVisible()
  await p.keyboard.press('c')
  await expect(p.getByLabel('Back', { exact: true })).toHaveValue(definition)
  await p.getByLabel('Front', { exact: true }).fill(question)
  await p.keyboard.press('Control+Enter')
  await expect(p.getByRole('heading', { name: 'Every highlight has a citation' })).toBeVisible()
  await btn(p, 'Show all highlights').click()
  await expect(btn(p, 'Open main note ' + title)).toBeVisible()
  await p.keyboard.press('j')
  await expect(btn(p, 'Edit flashcard ' + question)).toBeVisible()
  await p.keyboard.press('Enter')
  await expect(btn(p, 'Read from here')).toBeVisible()
  await expect(area.getByText(definition)).toBeVisible()
  await btn(p, 'Close reader').click()
  await expect(quote(p)).toHaveText(definition)
  await p.keyboard.press('Escape')
  await expect(btn(p, 'Highlights 2')).toBeFocused()
  await expect(p.getByRole('article')).toHaveCount(2)
  await btn(p, 'Settings').click()
  const backup = await downloadBackup(p)
  const { books, notes, cards, highlights, boards } = backup.data
  expect(books.filter((b) => b.shelves?.includes('Field studies')).map((b) => b.page)).toEqual([2, 2])
  const note = notes.find((n) => n.title === title)!
  const card = cards.find((c) => c.front === question)!
  expect(
    indexNotes(notes)
      .outgoing.get(note.id)
      ?.map((n) => n.id),
  ).toContain('idea-0')
  for (const [source, text] of [
    [note.source, stars],
    [card.source, definition],
  ] as const) {
    const { id, color: _, hidden, ...passage } = highlights.find((h) => h.quote === text)!
    expect(hidden).toBe(false)
    expect(source).toEqual({ ...passage, highlightId: id })
    expect(boards![0].items.some((i) => i.source?.highlightId === id)).toBeTruthy()
  }
  await p.keyboard.press('Escape')
  await restore(p, backup.file)
  await btn(p, 'Highlights 2').click()
  await expect(btn(p, 'No main note or flashcard 0')).toBeVisible()
  await btn(p, 'All highlights 2').click()
  await expect(quote(p)).toHaveText(stars)
  await p.keyboard.press('Shift+f')
  await expect(p).toHaveURL(/#flow$/)
  await expect(p.getByRole('main')).toContainText(stars)
  await p.goBack()
  await expect(quote(p)).toHaveText(stars)
})

test('cancel, drafts and detached cards cannot advance a passage, and a linked save waits for disk', async ({
  page: p,
}) => {
  await library(p)
  await btn(p, 'Highlights 2').click()
  await p.keyboard.press('n')
  await p.getByLabel('Note title').fill('Unfinished')
  await p.keyboard.press('Escape')
  await expect(quote(p)).toHaveText('Sentence 1')
  await p.keyboard.press('n')
  await btn(p, 'Cancel').click()
  await expect(quote(p)).toHaveText('Sentence 1')
  await p.keyboard.press('c')
  await btn(p, 'Unlink source').click()
  await p.getByLabel('Front', { exact: true }).fill('Unrelated')
  await p.keyboard.press('Control+Enter')
  await expect(p.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await expect(quote(p)).toHaveText('Sentence 1')
  await p.keyboard.press('n')
  await p.getByLabel('Note title').fill('Saved reference')
  await withBlockedWrite(p, async () => {
    await p.keyboard.press('Control+Enter')
    await expect(modal(p)).toHaveCount(0)
    await expect(quote(p)).toHaveText('Sentence 1')
    await expect(btn(p, 'No main note or flashcard 2')).toBeVisible()
  })
  await expect(quote(p)).toContainText('Long passage')
  await expect(btn(p, 'No main note or flashcard 1')).toBeVisible()
  await p.keyboard.press('c')
  await p.getByLabel('Front', { exact: true }).fill('Question about this passage')
  await rejectWrite(p, 'cards')
  await p.keyboard.press('Control+Enter')
  await expect(btn(p, 'Retry')).toBeVisible()
  await expect(quote(p)).toContainText('Long passage')
  await expect(btn(p, 'No main note or flashcard 1')).toBeVisible()
  await btn(p, 'Retry').click()
  await expect(btn(p, 'No main note or flashcard 0')).toBeVisible()
  await btn(p, 'All highlights 2').click()
  await btn(p, 'Next highlight').click()
  await btn(p, 'Edit flashcard Question about this passage').click()
  await btn(p, 'Unlink source').click()
  await expect(p.getByLabel('Back', { exact: true })).toBeFocused()
  await p.keyboard.press('Control+Enter')
  await expect(btn(p, 'No main note or flashcard 1')).toBeVisible()
  await btn(p, 'No main note or flashcard 1').click()
  await expect(quote(p)).toContainText('Long passage')
})

async function citedCard(p: Page) {
  await library(p, 1)
  await btn(p, 'Highlights 1').click()
  await p.keyboard.press('c')
  await p.getByLabel('Front', { exact: true }).fill('Which season?')
  await p.getByLabel('Back', { exact: true }).fill('Summer')
  await p.keyboard.press('Control+Enter')
  await btn(p, 'Dismiss confirmation').click()
  await btn(p, 'Show all highlights').click()
  const edit = btn(p, 'Edit flashcard Which season?')
  await expect(edit).toBeVisible()
  return edit
}

test('editing a citation twice keeps pending changes and never revives an unlinked source', async ({
  page: p,
}) => {
  const edit = await citedCard(p)
  const back = p.getByLabel('Back', { exact: true })
  const deck = p.getByLabel('Deck', { exact: true })
  await edit.click()
  await back.fill('Winter')
  await withBlockedWrite(p, async () => {
    await p.keyboard.press('Control+Enter')
    await edit.click()
    await expect(back).toHaveValue('Winter')
    await deck.fill('Seasons')
    await p.keyboard.press('Control+Enter')
    await expect(modal(p)).toHaveCount(0)
  })
  await expect(p.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await p.reload()
  await btn(p, 'Highlights 1').click()
  await btn(p, 'Show all highlights').click()
  await edit.click()
  await expect(back).toHaveValue('Winter')
  await expect(deck).toHaveValue('Seasons')
  await btn(p, 'Unlink source').click()
  await rejectWrite(p, 'cards')
  await p.keyboard.press('Control+Enter')
  await expect(btn(p, 'Retry')).toBeVisible()
  await expect(edit).toHaveCount(0)
  await expect(btn(p, 'No main note or flashcard 0')).toBeVisible()
  await btn(p, 'Retry').click()
  await expect(btn(p, 'No main note or flashcard 1')).toBeVisible()
})

test('deleting a cited card then going back cannot reopen the missing card', async ({ page: p }) => {
  const edit = await citedCard(p)
  await p.keyboard.press('g')
  await p.keyboard.press('c')
  await btn(p, 'Browse flashcards').click()
  await p.getByRole('button', { name: /Which season/ }).click()
  await btn(p, 'Delete').click()
  await withBlockedWrite(p, async () => {
    await btn(p, 'Delete flashcard').click()
    await expect(modal(p)).toHaveCount(0)
    await p.goBack()
    await expect(btn(p, 'All highlights 1')).toHaveAttribute('aria-pressed', 'true')
    await expect(quote(p)).toBeVisible()
    await expect(btn(p, 'No main note or flashcard 0')).toBeVisible()
    await expect(edit).toHaveCount(0)
  })
  await expect(btn(p, 'No main note or flashcard 1')).toBeVisible()
})

test('night at phone width handles all result pages, quote scrolling and filtered books', async ({
  page: p,
}) => {
  await library(p, 26)
  await p.setViewportSize({ width: 320, height: 675 })
  await p.evaluate(() => (document.documentElement.dataset.appearance = 'night'))
  await btn(p, 'Highlights 26').click()
  await btn(p, 'List').click()
  await btn(p, 'Next page of highlights').click()
  await expect(quote(p)).toHaveText('Sentence 21')
  await btn(p, 'Next highlight').click()
  await expect(quote(p)).toHaveText('Sentence 22')
  await btn(p, 'Find highlights').click()
  await p.getByLabel('Search highlights').fill('Long passage')
  await p
    .getByRole('region', { name: 'Highlight results' })
    .getByRole('button', { name: /Volume 26/ })
    .click()
  await expect(quote(p)).toHaveCount(1)
  await expect(quote(p)).toContainText('Long passage')
  await quote(p).focus()
  await quote(p).press('ArrowDown')
  await expect.poll(() => quote(p).evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await btn(p, 'Show full passage').click()
  await expect.poll(() => quote(p).evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThan(2)
  await btn(p, 'Collapse passage').click()
  await expect
    .poll(() => quote(p).evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(50)
  const result = await new AxeBuilder({ page: p })
    .include('.highlights-page')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(result.violations.map((v) => v.id)).toEqual([])
  await expect(
    p.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).resolves.toBeLessThan(2)
  await btn(p, 'Books').click()
  await p.getByLabel('Search books').fill('West')
  await btn(p, 'Highlights 13').click()
  await p.keyboard.press('/')
  await expect(p.getByLabel('Search highlights')).toBeFocused()
  await p.getByLabel('Search highlights').fill('Long passage')
  await expect(p.getByRole('heading', { name: 'No matching highlights' })).toBeVisible()
  await btn(p, 'Clear search').click()
  await expect(btn(p, 'No main note or flashcard 13')).toBeVisible()
  await btn(p, 'Books').click()
  await expect(p.getByLabel('Search books')).toHaveValue('West')
})
