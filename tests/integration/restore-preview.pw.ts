import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { blank } from '../../src/seed'
import { exportBackup } from '../../src/backup'
import { downloadBackup } from './download'
import { goToDesk, expect, test } from './harness'

const dialog = (p: Page) => p.getByRole('dialog')
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const preview = (p: Page) => p.getByRole('heading', { name: 'Restore backup?' })
const filename = 'Recovered-copy-'.repeat(10) + 'Δ.lumen'
async function replacement(page: Page) {
  const file = await exportBackup(blank(), async () => {
    throw Error('No attachments expected')
  })
  await page.getByLabel('Backup file').setInputFiles({
    name: filename,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await expect(preview(page)).toBeVisible()
}
test.describe.configure({ timeout: 120_000 })
test('preview compares counts, offers an exact export and cancels without replacing the current data', async ({
  page,
}) => {
  await goToDesk(page)
  await page.keyboard.press('Space')
  await btn(page, 'Show answer').waitFor()
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await btn(page, 'Settings').click()
  await expect(dialog(page)).toContainText(new URL(page.url()).origin)
  const before = await downloadBackup(page)
  await replacement(page)
  await expect(preview(page)).toBeFocused()
  await expect(dialog(page)).toContainText(filename)
  const table = page.getByRole('table', { name: 'Library and backup contents' })
  for (const [row, here] of [
    ['Notes', 15],
    ['Flashcards', 12],
    ['Books', 3],
    ['Boards', 1],
    ['Reviews', 1],
    ['Flashcard images', 0],
  ] as const) {
    const tr = table.getByRole('row', { name: new RegExp('^' + row) })
    await expect(tr.getByRole('cell')).toHaveText([String(here), '0'])
    await expect(tr.locator('.fewer')).toHaveCount(here ? 1 : 0)
  }
  const backup = await downloadBackup(page, 'Export current library')
  expect(backup.file.name).toContain('before-restore')
  expect(backup.file.buffer.equals(before.file.buffer)).toBe(true)
  await expect(preview(page)).toBeVisible()
  await btn(page, 'Cancel').click()
  await page.reload()
  await btn(page, 'Settings').click()
  const after = await downloadBackup(page)
  expect(after.file.buffer.equals(before.file.buffer)).toBe(true)
})

test('preview is keyboard accessible in a small dark window, including a warning for unfinished writing', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'night'))
  await page.goto('/#flow/idea-0')
  await page.getByRole('button', { name: /Start session/ }).click()
  await page.getByRole('button', { name: /Hide note/ }).click()
  await page.getByLabel('Your explanation').fill('I have a response still in progress.')
  await btn(page, 'Settings').click()
  await expect(btn(page, 'Restore backup')).toBeEnabled()
  await page.setViewportSize({ width: 320, height: 568 })
  await replacement(page)
  await expect(dialog(page)).toContainText('replaces your current Flow')
  await expect(preview(page)).toBeInViewport({ ratio: 1 })
  expect(await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  const result = await new AxeBuilder({ page })
    .include('.restore-preview')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(result.violations.map((v) => [v.id, v.nodes[0].failureSummary])).toEqual([])
  await page.keyboard.press('Tab')
  await expect(btn(page, 'Export current library')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Your explanation')).toHaveValue('I have a response still in progress.')
})

test('restore preview cannot overwrite a newer library saved in a second tab', async ({
  page,
  context,
}) => {
  await goToDesk(page)
  await btn(page, 'Settings').click()
  await replacement(page)
  const other = await context.newPage()
  await goToDesk(other)
  await other.keyboard.press('d')
  await other.getByLabel('Custom limit').fill('4')
  await btn(other, 'Save plan').click()
  await expect(other.locator('.hero')).toContainText('4 flashcards to review')
  await other.close()
  await page.bringToFront()
  await btn(page, 'Restore backup').click()
  await expect(dialog(page)).toContainText('The library changed')
  await expect(dialog(page)).toContainText('reload this tab')
  await btn(page, 'Close message').click()
  await expect(dialog(page)).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.hero')).toContainText('4 flashcards to review')
})
