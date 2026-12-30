import type { Locator, Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { expect, goToDesk, test } from './harness'

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const actions = (page: Page) => page.getByRole('group', { name: 'Passage actions' })
const margin = (page: Page) => page.getByRole('form', { name: 'Margin comment' })
const comment = (page: Page) =>
  margin(page).getByRole('textbox', { name: 'Margin comment', exact: true })
const reference = (page: Page) => page.getByRole('region', { name: 'Reference note', exact: true })

async function read(page: Page, file: ReturnType<typeof epubFixture>) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(button(page, 'Select text')).toBeVisible({ timeout: 15000 })
}

async function select(text: Locator) {
  await text.evaluate((node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  })
  await expect(actions(text.page())).toBeVisible()
}

for (const format of ['epub', 'pdf'] as const) {
  test(
    format + ' saves and recolors one reference entry, then edits the same comment in both views',
    async ({ page }) => {
      await read(page, format === 'pdf' ? pdfFixture() : epubFixture())
      const quote = format === 'pdf' ? 'Letters become landmarks.' : 'Stars are visible after dusk.'
      const text = area(page).getByText(quote, { exact: true })
      await select(text)
      await page.keyboard.press('h')
      await expect(page.getByText(/Saved to this book’s reference note/)).toBeVisible()
      await button(actions(page), 'Flag for Inbox').click()
      await button(actions(page), 'Highlight in mint').click()
      await expect(button(actions(page), 'Remove flag')).toBeVisible()
      await button(actions(page), 'Add comment').click()
      await expect(margin(page)).toContainText(quote)
      await expect(comment(page)).toBeFocused()
      await comment(page).fill('An initial observation')
      await button(margin(page), 'Save comment').click()
      await expect(comment(page)).toHaveValue('')
      const entry = page.locator('.reader-quote')
      await expect(entry).toHaveCount(1)
      await expect(entry).toContainText('An initial observation')
      await expect(entry).toHaveAttribute('data-highlight', 'mint')
      await button(page, 'Open reference note').click()
      await expect(button(reference(page), 'Reference entries 1')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      const row = reference(page).getByRole('listitem')
      await expect(row).toHaveCount(1)
      const id = await row.getAttribute('data-entry-id')
      expect(id).toBeTruthy()
      await reference(page)
        .getByRole('checkbox', { name: /No main note or flashcard/ })
        .check()
      await expect(row).toContainText(quote)
      await expect(row).toContainText('An initial observation')
      await expect(button(row, 'Remove flag')).toBeVisible()
      await expect(button(row, 'Create flashcard')).toBeEnabled()
      await expect(button(row, 'Create main note')).toBeEnabled()
      await button(row, 'Edit comment').click()
      const editor = page.getByRole('dialog').getByRole('textbox', { name: 'Comment', exact: true })
      await expect(editor).toHaveValue('An initial observation')
      await editor.fill('A clearer observation')
      await button(page, 'Save reference entry').click()
      await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
      await expect(entry).toContainText('A clearer observation')
      await page.reload()
      await button(page, 'Margin').click()
      await expect(entry).toHaveCount(1)
      await expect(entry).toContainText('A clearer observation')
      await button(entry, 'Edit comment').click()
      await expect(comment(page)).toHaveValue('A clearer observation')
      await button(margin(page), 'Done').click()
      await button(page, 'Open reference note').click()
      await expect(row).toHaveAttribute('data-entry-id', id!)
      await button(row, 'Remove flag').click()
      await expect(button(row, 'Flag for Inbox')).toBeVisible()
      await page.keyboard.press('Escape')
      await button(entry, 'Review removal of reference entry').click()
      await expect(page.getByRole('dialog')).toContainText('A clearer observation')
      await button(page, 'Hide highlight color').click()
      await expect(entry).toContainText('Color hidden')
      await expect(entry).toContainText(quote)
      await expect(button(page, 'Hide highlights')).toHaveCount(0)
      await button(entry, 'Show highlight color').click()
      await expect(entry).toHaveAttribute('data-highlight', 'mint')
      await button(entry, 'Review removal of reference entry').click()
      await expect(button(page, 'Delete reference entry and highlight')).toBeEnabled()
      await button(page, 'Cancel').click()
      await expect(entry).toContainText(quote)
      await button(entry, 'Review removal of reference entry').click()
      await button(page, 'Delete reference entry and highlight').click()
      await expect(entry).toHaveCount(0)
      await expect(button(page, 'Hide highlights')).toHaveCount(0)
    },
  )
}

test('two identical passages and a page comment have independent identities in the margin', async ({
  page,
}) => {
  await read(page, epubFixture())
  await button(page, 'Next section').click()
  const paragraphs = area(page).locator('p')
  await expect(paragraphs).toHaveCount(66)
  for (const idx of [0, 1]) {
    await select(paragraphs.nth(idx))
    await page.keyboard.press('h')
    await expect(button(actions(page), 'Flag for Inbox')).toBeVisible()
    if (idx === 1) await button(actions(page), 'Flag for Inbox').click()
    await page.keyboard.press('Escape')
  }
  await page.keyboard.press('m')
  await expect(margin(page).locator('.reader-margin-quote')).toHaveCount(0)
  await comment(page).fill('A section-wide observation')
  await comment(page).press('Control+Enter')
  const entries = page.locator('.reader-quote')
  await expect(entries).toHaveCount(3)
  await expect(entries.filter({ hasText: 'In Inbox' })).toHaveCount(1)
  await button(page, 'Open reference note').click()
  const rows = reference(page).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  const ids = await rows.evaluateAll((elements) =>
    elements.map((el) => el.getAttribute('data-entry-id')),
  )
  expect(new Set(ids).size).toBe(3)
  await reference(page).getByRole('searchbox').fill('single cloud')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'In Inbox' })).toHaveCount(1)
  await reference(page).getByRole('searchbox').fill('section-wide')
  await expect(rows).toHaveCount(1)
})

test('older shared highlights keep other comments safe while the reader resolves direct and written links', async ({
  page,
}) => {
  const point = { bookId: 'guide', page: 1, quote: 'Stars are visible after dusk.' }
  const created = Date.now() - 1000
  const book = {
    id: 'guide',
    title: 'Field notes',
    author: 'Lumen tests',
    format: 'epub' as const,
    pages: 2,
    page: 1,
    fraction: 0,
    updated: created,
  }
  const common = { created, updated: created, tags: [], links: [] }
  const entry = { ...common, role: 'reference' as const, source: { ...point, highlightId: 'mark' } }
  const backup = await exportBackup(
    {
      books: [book],
      cards: [],
      logs: [],
      positions: {},
      highlights: [{ ...point, id: 'mark', color: 'mint' }],
      notes: [
        {
          ...entry,
          id: 'first',
          title: 'First comment',
          body: 'Initial [[Evening]] idea',
          links: ['main'],
        },
        { ...entry, id: 'second', title: 'Second comment', body: 'A separate idea' },
        { ...common, id: 'main', title: 'Evening', body: 'The sky changes.' },
      ],
    },
    async () => new Blob([new Uint8Array(epubFixture().buffer)]),
  )
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'shared.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.goto('/#reader/guide')
  await button(page, 'Margin').click()
  const first = page.locator('.reader-quote[data-entry-id=first]')
  const second = page.locator('.reader-quote[data-entry-id=second]')
  const dialog = page.getByRole('dialog')
  const review = async () => {
    await button(first, 'Review removal of reference entry').click()
    await expect(dialog).toContainText('Several comments share this highlight')
    await dialog.getByRole('button', { name: /First comment/ }).click()
    await expect(dialog).toContainText('The shared highlight and other comments stay in place')
  }
  await button(first, 'Edit comment').click()
  await comment(page).fill('Updated [[Evening]] idea')
  await review()
  await expect(dialog).toContainText('Finish or discard your draft')
  await expect(button(dialog, 'Delete reference entry')).toBeDisabled()
  await button(dialog, 'Cancel').click()
  await expect(comment(page)).toHaveValue('Updated [[Evening]] idea')
  await button(margin(page), 'Save comment').click()
  await expect(page.getByText(/Comment saved · Section 1/)).toBeVisible()
  await review()
  const use = dialog.getByRole('button', { name: /Evening/ })
  await expect(use).toHaveCount(1)
  await use.click()
  const kind = dialog.getByRole('combobox', { name: 'Choose the link to review' })
  await expect(kind).toHaveValue('0')
  await expect(dialog).toContainText('Only the direct link from this entry is removed')
  await button(dialog, 'Unlink').click()
  await expect(button(dialog, 'Delete reference entry')).toBeDisabled()
  await use.click()
  await expect(dialog).toContainText('Updated [[Evening]] idea')
  await expect(dialog).toContainText('The linked words in this comment stay as plain text')
  await button(dialog, 'Unlink').click()
  await expect(dialog).toContainText('Updated Evening idea')
  await button(dialog, 'Delete reference entry').click()
  await expect(first).toHaveCount(0)
  await expect(second).toHaveAttribute('data-highlight', 'mint')
  await expect(second).toContainText('A separate idea')
  await button(second, 'Review removal of reference entry').click()
  await expect(button(dialog, 'Delete reference entry and highlight')).toBeEnabled()
  await button(dialog, 'Cancel').click()
})
