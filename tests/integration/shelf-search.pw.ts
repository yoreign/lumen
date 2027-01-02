import type { Page } from '@playwright/test'
import { exportBackup } from '../../src/backup'
import { seed } from '../../src/seed'
import { expect, goToDesk, test } from './harness'

const dialog = (p: Page) => p.getByRole('dialog')
const search = (p: Page) => dialog(p).getByRole('textbox', { name: 'Search workspace' })
const shelf = (p: Page) => dialog(p).getByRole('combobox', { name: 'Shelf for book search' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

test('keyboard shelf selection applies only to passage scans, including while changing shelves', async ({
  page,
}) => {
  await page.goto('/#library')
  await button(page, 'New shelf').click()
  await dialog(page).getByLabel('Shelf name').fill('  Reading   group  ')
  for (const name of ['The Art of Memory', 'The Focused Mind'])
    await dialog(page)
      .getByRole('checkbox', { name: new RegExp(name) })
      .check()
  await button(page, 'Create shelf').click()
  await expect(button(page, 'Edit shelf')).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.keyboard.type('book: darker water')
  await expect(search(page)).toHaveValue('book: darker water')
  await expect(shelf(page).locator('option:checked')).toHaveText('All books')
  await search(page).press('Control+Shift+Enter')
  await expect(shelf(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(shelf(page).locator('option:checked')).toHaveText('Reading group')
  await expect(shelf(page)).toHaveAccessibleDescription('2 books')
  await page.keyboard.press('Control+Enter')
  await expect(search(page)).toBeFocused()
  await expect(dialog(page)).toContainText('No matching passages')
  await search(page).press('Control+Shift+Enter')
  await page.keyboard.press('ArrowDown')
  await expect(shelf(page).locator('option:checked')).toHaveText('No shelf')
  await expect(dialog(page).getByText('1 book', { exact: true })).toBeVisible()
  await expect(dialog(page)).toContainText('1 matching page')
  await expect(dialog(page).locator('mark')).toHaveText('darker water')
  await page.keyboard.press('Control+Enter')
  await expect(search(page)).toBeFocused()
  await page.keyboard.press('Shift+Enter')
  await expect(button(page, 'Study in Flow')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search(page)).toBeFocused()
  await expect(shelf(page).locator('option:checked')).toHaveText('No shelf')
  await search(page).press('Control+Enter')
  await expect(search(page)).toHaveValue('book: darker water')
  await expect(dialog(page).getByRole('button', { name: 'Books', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await search(page).fill('card: three practice attempts')
  await expect(shelf(page).locator('option:checked')).toHaveText('No shelf')
  await search(page).press('Shift+Enter')
  await expect(button(page, 'Check source')).toBeVisible()
  await page.keyboard.press('b')
  await expect(page.getByRole('region', { name: 'Citation preview' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await search(page).fill('darker water')
  await expect(shelf(page).locator('option:checked')).toHaveText('All books')
  await search(page).press('Control+Enter')
  await expect(dialog(page)).toContainText('1 matching page')
  await search(page).press('Enter')
  await expect(page.getByRole('region', { name: 'Reading area' })).toContainText('darker water')
  await expect(page.getByRole('region', { name: 'Citation preview' })).toHaveCount(0)
})

test('a phone can switch past the page cap and discard old results, even with long shelf names', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const long = 'Ecology seminar · ' + '研究🌱'.repeat(12)
  const { data, files } = seed()
  data.books[1].shelves = [long, 'No shelf']
  // Each starter book has five sections containing “Try it from memory”.
  // Fill the global page limit before reaching the only copy of Living Systems.
  const book = data.books[0]
  for (let i = 0; i < 20; i++) {
    const id = 'volume-' + i
    data.books.unshift({ ...book, id, title: 'Volume ' + i, shelves: ['Other'] })
    files[id] = files[book.id]
  }
  const archive = await exportBackup(data, async (id) => files[id])
  await goToDesk(page)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'shelves.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await expect(button(page, 'View library')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 600 })
  await button(page, 'Search workspace').click()
  await search(page).fill('Try it from memory')
  await expect(dialog(page).getByText('23 books', { exact: true })).toBeVisible()
  await expect(shelf(page).getByRole('option', { name: 'Shelf “No shelf”' })).toHaveCount(1)
  await button(page, 'Search inside books').click()
  await expect(dialog(page)).toContainText('first 100 matching pages', { timeout: 25_000 })
  await button(page, 'Next results').click()
  await expect(dialog(page)).toContainText('41 of 100')
  await shelf(page).selectOption({ label: long })
  await expect(dialog(page)).toContainText('5 matching pages')
  await expect(dialog(page)).toContainText('1 of 5')
  await expect(dialog(page).locator('.book-excerpt strong')).toHaveText(Array(5).fill('Living Systems'))
  await expect(shelf(page)).toBeInViewport({ ratio: 1 })
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await shelf(page).selectOption({ label: 'All books' })
  await shelf(page).selectOption({ label: 'No shelf' })
  await expect(dialog(page)).toContainText('10 matching pages')
  await expect(dialog(page)).not.toContainText('Volume')
  await expect(dialog(page)).not.toContainText('Living Systems')
  await shelf(page).selectOption({ label: 'Other' })
  // Type while the new shelf is scanning. A bulk fill immediately after
  // changing the native picker can miss the WebKit text field.
  await search(page).focus()
  await search(page).selectText()
  await search(page).pressSequentially('note: Feedback loops')
  await expect(search(page)).toHaveValue('note: Feedback loops')
  await search(page).press('Enter')
  await expect(page.getByRole('heading', { name: 'Feedback loops' })).toBeVisible()
})
