import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { createNote, expect, goToDesk, openWorkspace, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialogs = '**/assets/Dialogs-*.js'
const entry = '**/assets/index-*.js'

test('a missing entry script offers recovery and reloads the same location and theme', async ({
  page,
}) => {
  await page.route(entry, (route) => route.abort())
  await page.goto('/?theme=moonlight&guide=1#library')
  await expect(page.locator('#root')).toBeEmpty()
  await expect(page.locator('#startup')).toHaveCSS('background-color', 'rgb(16, 28, 45)')
  await expect(page.getByText(/Lumen is having trouble starting/)).toBeVisible()
  await page.unroute(entry)
  await page.getByRole('link', { name: 'Reload Lumen' }).click()
  await expect(page.locator('main.view-library')).toBeVisible()
  await expect(page.locator('#startup')).toBeHidden()
  await expect(page).toHaveURL(/\?guide=1#library$/)
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'moonlight')
})

test('the recovery link is usable even if every script is unavailable', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Reload Lumen' })).toBeVisible()
  await expect(page.getByText('Opening your library…')).toBeHidden()
})

test('a broken dialog can still export the complete library and leaves the page intact', async ({
  page,
}) => {
  await page.route(dialogs, (route) => route.abort())
  await page.goto('/#notes')
  await createNote(page, 'Keep this work', 'Something worth saving.')
  await button(page, 'Settings').click()
  const dialog = page.getByRole('dialog', { name: 'Dialog unavailable' })
  await expect(dialog.getByRole('heading')).toBeFocused()
  const { data, files } = await downloadBackup(page)
  expect(data.notes.some((note) => note.title === 'Keep this work')).toBe(true)
  expect(data.books).toHaveLength(3)
  for (const book of data.books) expect(files[book.id].size).toBeGreaterThan(0)
  await button(page, 'Return to workspace').click()
  await expect(page.getByRole('heading', { name: 'Keep this work' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('textbox', { name: 'Search workspace' })).toBeFocused()
})

test('a failed view keeps navigation and protects a local draft from a reload', async ({ page }) => {
  await page.route('**/assets/LibraryView-*.js', (route) => route.abort())
  await goToDesk(page)
  await page.keyboard.press('n')
  const title = page.getByLabel('Note title', { exact: true })
  await title.fill('Unfinished writing')
  await page.keyboard.press('Escape')
  await openWorkspace(page, 'Library')
  await expect(page.getByRole('heading', { name: 'This view could not load' })).toBeVisible()
  await expect(button(page, 'Reload')).toHaveCount(0)
  await button(page, 'Back to Desk').click()
  await expect(page.getByRole('heading', { name: 'Desk', exact: true })).toBeVisible()
  await button(page, 'New').click()
  await page.getByRole('button', { name: /^Resume main note/ }).click()
  await expect(title).toHaveValue('Unfinished writing')
})

test('a slow dialog can be cancelled without reopening when loading completes', async ({ page }) => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  await page.route(dialogs, async (route) => {
    await promise
    await route.continue()
  })
  await goToDesk(page)
  await button(page, 'Settings').click()
  const loaded = page.waitForResponse(dialogs)
  await page.getByRole('dialog', { name: 'Opening dialog' }).getByText('Cancel').click()
  resolve()
  await loaded
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Settings').click()
  await expect(button(page, 'Updates')).toBeVisible()
})

test('storage failures explain how to retry without clearing an existing library', async ({ page }) => {
  await page.goto('/#notes')
  await createNote(page, 'Before the failure', 'Still here.')
  await expect(page.getByRole('button', { name: /Library saved/ })).toBeVisible()
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('simulated-storage-limit')) {
      sessionStorage.setItem('simulated-storage-limit', '1')
      IDBFactory.prototype.open = () => {
        throw new DOMException('Full', 'QuotaExceededError')
      }
    }
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Free up space')
  await expect(page.getByText(/Clearing it deletes your local library/)).toContainText(
    new URL(page.url()).origin,
  )
  await button(page, 'Try again').click()
  await expect(page.getByRole('heading', { name: 'Before the failure' })).toBeVisible()
})
