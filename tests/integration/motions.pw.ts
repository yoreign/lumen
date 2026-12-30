import { expect, test } from './harness'

test('keyboard search opens the first matching book or note and Escape clears the input', async ({
  page,
}) => {
  await page.goto('/#library')
  const search = page.getByRole('textbox', { name: 'Search books' })
  await expect(search).toBeVisible()
  await page.keyboard.press('j')
  await expect(page.getByRole('button', { name: /^EPUB .*The Art of Memory/i })).toBeFocused()
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill('Living Systems')
  await search.press('Enter')
  await expect(page.getByRole('region', { name: 'Reading area' })).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('n')
  const notes = page.getByRole('textbox', { name: 'Search notes' })
  await expect(notes).toBeVisible()
  await page.keyboard.press('/')
  await notes.fill('Interleaved practice')
  await expect(
    page.getByRole('article').getByRole('heading', { name: 'Interleaved practice' }),
  ).toBeVisible()
  await notes.press('Enter')
  await expect(notes).not.toBeFocused()
  await page.keyboard.press('/')
  await notes.press('Escape')
  await expect(notes).toHaveValue('')
  await expect(notes).not.toBeFocused()
})

test('tablet navigation stays operable after rotation and restores focus after Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 960 })
  await page.goto('/#desk')
  const toggle = page.getByRole('button', { name: 'Toggle sidebar' })
  await toggle.click()
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await toggle.click()
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible()
  await page.setViewportSize({ width: 1060, height: 760 })
  await page.getByRole('button', { name: 'Start review' }).click()
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible()
})

test('changing a Flow source protects an unfinished explanation', async ({ page }) => {
  await page.goto('/#flow')
  await page.getByRole('button', { name: 'Start session' }).click()
  await page.getByRole('button', { name: 'Hide note' }).click()
  const draft = page.getByRole('textbox', { name: 'Your explanation' })
  await draft.fill('An attempt, in progress.')
  await page.getByRole('button', { name: 'Main notes', exact: true }).click()
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Feedback loops/ })
    .click()
  await page.getByRole('button', { name: 'Study in Flow' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Flow', exact: true }).click()
  await expect(draft).toHaveValue('An attempt, in progress.')
  await page.getByRole('button', { name: 'Main notes', exact: true }).click()
  await page
    .locator('.notes-list')
    .getByRole('button', { name: /^Feedback loops/ })
    .click()
  await page.getByRole('button', { name: 'Study in Flow' }).click()
  await dialog.getByRole('button', { name: 'Discard and switch' }).click()
  await expect(page.getByRole('button', { name: 'Feedback loops' })).toBeVisible()
  await page.getByRole('button', { name: 'Start session' }).click()
  await expect(page.getByRole('heading', { name: 'Feedback loops' })).toBeVisible()
})
