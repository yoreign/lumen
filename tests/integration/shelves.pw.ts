import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { downloadBackup } from './download'
import { seed } from '../../src/seed'
import { exportBackup } from '../../src/backup'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const open = (page: Page, title: string) => page.locator('.library-open').filter({ hasText: title })
const modal = (page: Page) => page.getByRole('dialog')
const memory = 'The Art of Memory'
const systems = 'Living Systems'
const focus = 'The Focused Mind'

async function start(page: Page) {
  await page.goto('/#library')
  await expect(button(page, 'New shelf')).toBeVisible()
}
async function addPair(page: Page) {
  await page.keyboard.press('s')
  const form = modal(page)
  await form.getByLabel('Shelf name').fill('  Seminars   1   ')
  for (const title of [memory, focus])
    await form.getByRole('checkbox', { name: new RegExp(title) }).check()
  await button(page, 'Create shelf').click()
  await expect(button(page, 'Edit shelf')).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(page.getByRole('status').filter({ hasText: '2 books' })).toHaveText(
    '2 books · 10 main notes · 7 flashcards',
  )
}

test('organizing across shelves keeps the source and saved position through backup and removal', async ({
  page,
}) => {
  await start(page)
  await addPair(page)
  await page.keyboard.press('j')
  await expect(open(page, memory)).toBeFocused()
  await page.keyboard.press('p')
  await expect(button(page, 'Unpin from Desk ' + memory)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('e')
  const editor = modal(page)
  await editor.getByRole('textbox', { name: 'Shelves' }).fill('Essays')
  await page.keyboard.press('Enter')
  await button(page, 'Save').click()
  await button(page, 'Edit ' + focus).click()
  await editor.getByRole('checkbox', { name: /Finished/ }).check()
  await button(page, 'Save').click()
  await expect(open(page, focus)).toContainText('Finished')
  await page.keyboard.press('Shift+s')
  await editor.getByLabel('Shelf name').fill('essays')
  await expect(editor.getByRole('alert')).toContainText('already exists')
  await expect(button(page, 'Save shelf')).toBeDisabled()
  await editor.getByLabel('Shelf name').fill('Seminar notes')
  await button(page, 'Save shelf').click()
  await expect(button(page, 'Edit shelf')).toBeVisible()
  await button(page, 'Settings').click()
  const snapshot = await downloadBackup(page)
  expect(snapshot.data.books.find((b) => b.title === memory)).toMatchObject({
    shelves: ['Essays', 'Seminar notes'],
    pinned: true,
    page: 4,
  })
  expect(snapshot.data.books.find((b) => b.title === focus)).toMatchObject({
    shelves: ['Seminar notes'],
    finished: true,
    page: 3,
  })
  await page.keyboard.press('Escape')
  await button(page, 'Edit shelf').click()
  await button(page, 'Remove shelf').click()
  await editor.getByRole('button', { name: 'Remove shelf' }).click()
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(open(page, memory)).toContainText('60%')
  await expect(open(page, focus)).toContainText('Finished')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles(snapshot.file)
  await expect(editor.getByRole('heading', { name: /Restore backup/ })).toBeVisible()
  await editor.getByRole('button', { name: 'Restore backup' }).click()
  await expect(button(page, 'View library')).toBeVisible()
  await page.reload()
  await expect(page.locator('.read-card')).toHaveCount(2)
  await expect(page.locator('.read-card').first()).toContainText(memory)
  await button(page, 'View library').click()
  await expect(page.getByRole('group', { name: 'Shelves' })).toContainText('Seminar notes')
  await page.getByLabel('Reading status').selectOption('Finished')
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(open(page, focus)).toBeVisible()
})

test('keyboard practice and scheduled review use matching sources and keep the filter on return', async ({
  page,
}) => {
  await start(page)
  await addPair(page)
  const group = page.getByRole('group', { name: 'Study these books' })
  await expect(group.getByRole('button', { name: /Review 7 flashcards/ })).toBeVisible()
  await page.keyboard.press('Shift+r')
  const practice = page.getByRole('region', { name: 'Practice', exact: true })
  await expect(practice.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '7')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(practice.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Edit shelf')).toBeVisible()
  await expect(group.getByRole('button', { name: /Review 7 flashcards/ })).toBeVisible()
  await page.keyboard.press('/')
  const search = page.getByRole('textbox', { name: 'Search books' })
  await search.fill('focused')
  await search.press('Enter')
  await button(page, 'Close reader').click()
  await expect(search).toHaveValue('focused')
  await expect(open(page, focus)).toBeFocused()
  await expect(group.getByRole('button', { name: /Review 2 flashcards/ })).toBeVisible()
  await page.keyboard.press('r')
  const scheduled = page.getByRole('region', { name: 'Review', exact: true })
  await expect(scheduled.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(scheduled.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await expect(group.getByRole('button', { name: /Review 1 flashcard/ })).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.logs).toHaveLength(1)
  expect(data.logs[0].deck).toBe('Attention')
})

test('a narrow screen keeps shelves, long labels and details inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await start(page)
  await addPair(page)
  const menu = page.getByRole('combobox', { name: 'Shelf', exact: true })
  await expect(menu).toBeVisible()
  await menu.selectOption({ label: 'No shelf (1)' })
  await expect(page.getByRole('article')).toHaveCount(1)
  await button(page, 'Edit ' + systems).click()
  const dialog = modal(page)
  const long = '研究🌱'.repeat(24)
  await dialog.getByRole('textbox', { name: 'Shelves' }).fill(long)
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: /Take off shelf/ })).toBeVisible()
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await button(page, 'Save').click()
  await expect(page.getByRole('article')).toHaveCount(3)
  await expect(menu).toContainText('研究🌱'.repeat(20))
  expect(await page.getByRole('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
})

test('large shelves page through books by keyboard and keep a filtered selection across pages', async ({
  page,
}) => {
  const { data, files } = seed()
  const original = data.books[0]
  const books = Array.from({ length: 127 }, (_, i) => ({
    ...original,
    id: 'local-' + i,
    title: 'Chapter ' + (i + 1),
    shelves: i === 40 ? ['First pass'] : undefined,
    author: i % 2 === 0 ? 'West' : 'East',
  }))
  const backup = await exportBackup(
    { ...data, books, notes: [], cards: [], boards: [] },
    async () => files[original.id],
  )
  await page.goto('/')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'bulk.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await backup.arrayBuffer()),
  })
  await button(page, 'Restore backup').click()
  await button(page, 'View library').click()
  await expect(page.getByRole('article')).toHaveCount(24)
  await page.getByLabel('Sort books').selectOption('Title')
  await open(page, 'Chapter 24').focus()
  await page.keyboard.press('j')
  await expect(open(page, 'Chapter 25')).toBeFocused()
  await page.keyboard.press('k')
  await expect(open(page, 'Chapter 24')).toBeFocused()
  await button(page, 'Next page of books').click()
  await expect(open(page, 'Chapter 25')).toBeFocused()
  await page.keyboard.press('s')
  const form = modal(page)
  await form.getByLabel('Shelf name').fill('Selected readings')
  await form.getByLabel('Find books to include').fill('West')
  await button(page, 'Select 64 matching').click()
  await button(page, 'Next page of shelf books').click()
  await expect(form.getByRole('checkbox').last()).toBeChecked()
  await form.getByRole('checkbox').last().uncheck()
  await expect(form.getByRole('status')).toContainText('63 selected')
  await button(page, 'Create shelf').click()
  await expect(page.getByRole('status').filter({ hasText: '63 books' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(24)
  await button(page, 'Next page of books').click()
  await expect(open(page, 'Chapter 49')).toBeFocused()
  await page.keyboard.press('Enter')
  await button(page, 'Close reader').click()
  await expect(open(page, 'Chapter 49')).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Sort books' })).toHaveValue('Title')
})
