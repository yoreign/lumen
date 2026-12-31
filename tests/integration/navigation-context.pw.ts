import { expect, goToDesk, test } from './harness'

test('an open note keeps its enclosing tag through history, reload and changes of workspace', async ({
  page,
}) => {
  await goToDesk(page)
  const rail = page.getByRole('complementary', { name: 'Sidebar' })
  const tag = rail.getByRole('button', { name: /^memory/ })
  const note = page.getByRole('article').getByRole('heading', { name: 'Retrieval practice' })
  await tag.click()
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Retrieval practice/ })
    .click()
  await expect(note).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await rail.getByRole('button', { name: 'Library', exact: true }).click()
  await page.goBack()
  await expect(note).toBeVisible()
  await expect(page.getByRole('heading', { name: 'memory', exact: true })).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.reload()
  await expect(note).toBeVisible()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Clear tag' }).click()
  await expect(tag).not.toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
  await page.goBack()
  await expect(tag).toHaveAttribute('aria-current', 'page')
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'All notes', exact: true })).toBeVisible()
})
