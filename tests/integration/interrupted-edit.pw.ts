import { withBlockedWrite } from './blocked'
import { createNote, expect, test } from './harness'

test('an interrupted new note can be resumed in the same tab after reload', async ({
  page,
  context,
}) => {
  await page.goto('/#notes')
  const notes = page.getByRole('heading', { name: 'All notes', exact: true })
  await expect(notes).toBeVisible()
  const title = 'An interrupted idea'
  const body = 'A thought worth keeping through a reload.'
  const saved = page.getByText('Main note saved', { exact: true })
  const heading = page.getByRole('heading', { name: title, exact: true })

  // A separate same-origin reader keeps the write pending across navigation.
  const blocker = await context.newPage()
  await blocker.goto('/sun.svg')
  await page.bringToFront()
  await withBlockedWrite(blocker, async () => {
    await createNote(page, title, body)
    await expect(page.getByRole('status').filter({ hasText: 'Keep this tab open' })).toBeVisible()
    await expect(saved).toHaveCount(0)
    page.once('dialog', (prompt) => prompt.accept())
    await page.reload({ waitUntil: 'commit' })
  })
  await blocker.close()
  await expect(notes).toBeVisible()
  await expect(heading).toHaveCount(0)
  const menu = page.getByRole('button', { name: 'New', exact: true })
  await expect(menu).toHaveAccessibleDescription(/1 unfinished draft in this tab/i)
  await menu.click()
  await page.getByRole('button', { name: /^Resume main note/ }).click()
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue(title)
  const editor = page.getByRole('textbox', { name: 'Note', exact: true })
  await expect(editor).toHaveValue(body)
  await editor.press('Control+Enter')
  await expect(saved).toBeVisible()
  await page.reload()
  await expect(heading).toBeVisible()
  await expect(page.getByRole('article')).toContainText(body)
  await expect(menu).not.toHaveAccessibleDescription(/unfinished draft/i)
})

test('a margin draft updates the New badge live across a reader exit and save', async ({ page }) => {
  const open = async () => {
    await page.goto('/#reader/guide-1')
    await expect(page.getByRole('button', { name: 'Select text', exact: true })).toBeVisible()
    await page.keyboard.press('m')
  }
  const exit = async () => {
    await page.getByRole('button', { name: 'Close reader', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible()
  }
  const indicator = page.locator('#new-drafts')
  const newButton = page.getByRole('button', { name: 'New', exact: true })
  const margin = page
    .getByRole('form', { name: 'Margin comment' })
    .getByRole('textbox', { name: 'Margin comment', exact: true })
  await open()
  await margin.fill('An idea in the margin')
  await expect(indicator).toHaveText('1 unfinished draft in this tab')
  await expect(margin).toBeFocused()
  await exit()
  await expect(newButton).toHaveAccessibleDescription('1 unfinished draft in this tab')
  await open()
  await expect(margin).toHaveValue('An idea in the margin')
  await margin.press('Control+Enter')
  await expect(page.getByText(/Comment saved ·/).first()).toBeVisible()
  await expect(indicator).toHaveCount(0)
  await exit()
  await expect(newButton).not.toHaveAccessibleDescription(/unfinished draft/)
})

test('a tab-only draft protects the window until it is saved or discarded', async ({ page }) => {
  await page.goto('/#notes')
  await expect(page.getByRole('heading', { name: 'All notes' })).toBeVisible()
  const warns = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  const saved = page.getByRole('button', { name: /Library saved/ })
  const resume = page.getByRole('button', { name: /^1 draft in tab/ })
  await expect(saved).toBeVisible()
  expect(await warns()).toBe(false)
  await page.keyboard.press('n')
  const title = page.getByRole('textbox', { name: 'Note title' })
  await title.fill('Only in this tab')
  const body = page.getByRole('textbox', { name: 'Note', exact: true })
  await body.fill('Do not lose this before saving.')
  await page.keyboard.press('Escape')
  await expect(resume).toBeVisible()
  await expect(saved).toHaveCount(0)
  expect(await warns()).toBe(true)
  const prompt = page.waitForEvent('dialog')
  await page.close({ runBeforeUnload: true })
  const dialog = await prompt
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  await resume.click()
  await expect(page.getByRole('button', { name: /^Resume main note/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(body).toHaveValue('Do not lose this before saving.')
  await body.press('Control+Enter')
  await expect(saved).toBeVisible()
  await expect.poll(warns).toBe(false)
  await page.keyboard.press('n')
  await title.fill('Another draft')
  await page.keyboard.press('Escape')
  await resume.click()
  await page.getByRole('button', { name: /^Resume main note/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(saved).toBeVisible()
  expect(await warns()).toBe(false)
})
