import type { Locator, Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { blank, seed } from '../../src/seed'
import { deleteEntry } from '../../src/zettel/deletion'
import { saveHighlight } from '../../src/zettel/references'
import { test, expect } from './harness'

const button = (p: Page | Locator, name: string) => p.getByRole('button', { name, exact: true })
const quote = 'Close a book you have just read.'
const old = 'Rebuild the argument before checking.'
const current = 'Try to recall the first point.'

async function example() {
  const { data: sample, files } = seed()
  const book = sample.books[0]
  const span = { bookId: book.id, page: 1, start: 10, end: 10 + quote.length, quote }
  let data = saveHighlight({ ...blank(), books: [book] }, { ...span, id: 'old', color: 'mint' })
  data.notes[0].body = old
  data = deleteEntry(data, data.notes[0])
  data = saveHighlight(data, { ...span, id: 'current', color: 'mint' })
  const entry = data.notes[0]
  entry.body = current
  data.boards = [
    {
      id: 'practice',
      title: 'Practice',
      created: entry.created,
      updated: entry.updated,
      items: [{ id: 'pin', title: entry.title, lane: 'support', noteId: entry.id }],
      draft: '',
    },
  ]
  return exportBackup(data, async (id) => files[id])
}

test('deleted entries conceal an active exercise even when Studio hides sources in another tab', async ({
  page,
  context,
}) => {
  const file = await example()
  await page.goto('/#desk')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'recovery.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  const dialog = page.getByRole('dialog')
  async function history() {
    await button(page, 'Settings').click()
    await button(dialog, 'Note history').click()
    await button(dialog, 'Deleted reference entries (1)').click()
  }
  await history()
  await expect(dialog).toContainText(current)
  await expect(button(dialog, 'Append old comment')).toBeEnabled()
  const studio = await context.newPage()
  await studio.goto('/#studio/practice')
  await button(studio, 'Hide sources').click()
  await expect(button(studio, 'Show sources')).toBeVisible()
  const attempt = 'My explanation from memory.'
  await studio.getByRole('textbox', { name: 'Your synthesis' }).fill(attempt)
  await expect(studio.getByRole('region', { name: 'Synthesis' })).toContainText('Saved locally')
  await page.bringToFront()
  await expect(dialog).toContainText('Finish the exercise first')
  for (const text of [old, current, 'Close a book']) await expect(dialog).not.toContainText(text)
  await expect(dialog.getByRole('checkbox', { name: /Close a book/ })).toHaveCount(0)
  for (const action of ['Append old comment', 'Copy text', 'Clear this entry'])
    await expect(button(dialog, action)).toHaveCount(0)
  const search = dialog.getByRole('searchbox')
  await search.fill('Close a book')
  await expect(dialog).toContainText('No matching entries.')
  await search.clear()
  await button(dialog, 'Resume exercise').click()
  await expect(page).toHaveURL(/#studio\/practice$/)
  await expect(page.getByRole('textbox', { name: 'Your synthesis' })).toHaveValue(attempt)
  await button(page, 'Show sources').click()
  await history()
  for (const text of [quote, old, current]) await expect(dialog).toContainText(text)
  await button(dialog, 'Append old comment').click()
  const article = page.getByRole('article')
  await expect(article).toContainText(current)
  await expect(article).toContainText(old)
})
