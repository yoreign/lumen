import { expect, test } from './harness'

test('an Atlas comparison becomes a new note and a linked card', async ({ page }) => {
  await page.goto('/#atlas')
  const main = page.getByRole('main')
  await expect(main.getByRole('button', { name: /Explain a connection/ })).toBeVisible()
  await page.keyboard.press('x')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Compare with').selectOption({ label: 'Delays in a system' })
  const response = dialog.getByLabel('Your connection')
  await response.fill('Delayed feedback can make it harder to correct an inaccurate memory.')
  await expect(dialog.getByText('Existing path')).toHaveCount(0)
  await response.press('Control+Enter')
  await expect(dialog.getByText('Existing path')).toBeVisible()
  await expect(dialog.getByRole('checkbox', { name: /Add a flashcard/ })).toBeChecked()
  await dialog.getByRole('button', { name: 'Save linked main note' }).click()
  await expect(
    page.getByRole('heading', { name: 'Retrieval practice × Delays in a system' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Linked notes · 2' })).toBeVisible()
  await page.reload()
  const card = page.getByRole('button', { name: /How does “Retrieval practice”/ })
  await card.click()
  await expect(dialog.getByLabel('Back', { exact: true })).toHaveValue(/Delayed feedback/)
  await expect(dialog.getByLabel('Deck', { exact: true })).toHaveValue('Connections')
})

test('Markdown preview skips duplicates, then imports connected notes', async ({ page }) => {
  await page.goto('/#notes')
  await page.getByRole('button', { name: 'Import or export Markdown' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Markdown files').setInputFiles([
    {
      name: 'Existing bridge.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Useful for [[Reflective practice]] and [[Feedback loops]].'),
    },
    {
      name: 'Reflective practice.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Build a new connection.'),
    },
    {
      name: 'Feedback loops.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('An accidental duplicate.'),
    },
  ])
  await expect(dialog).toContainText('2 ready · 1 skipped')
  await dialog.getByRole('button', { name: 'Import notes' }).click()
  await expect(page.getByRole('heading', { name: 'Existing bridge' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Linked notes · 2' })).toBeVisible()
  await page.locator('.wiki-link').filter({ hasText: 'Reflective practice' }).click()
  await expect(page.getByRole('heading', { name: 'Backlinks · 1' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article')).toContainText('Build a new connection.')
})
