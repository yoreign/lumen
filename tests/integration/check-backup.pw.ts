import { test, expect, goToDesk } from './harness'
import { downloadBackup } from './download'
import type { Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const dialog = (p: Page) => p.getByRole('dialog')
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const drafts = (p: Page) => dialog(p).getByRole('note', { name: 'Unfinished drafts' })
const select = (p: Page) => dialog(p).getByLabel('File to verify')
const check = (p: Page) => button(p, 'Compare with library').click()
async function open(p: Page) {
  await goToDesk(p)
  await button(p, 'Settings').click()
  await expect(drafts(p)).toHaveCount(0)
  const copy = await downloadBackup(p)
  await button(p, 'Verify backup and check storage').click()
  await expect(button(p, 'Choose backup')).toBeFocused()
  await expect(drafts(p)).toHaveCount(0)
  return copy.file
}

test('backup and exact verification count private tab drafts separately from saved Studio writing', async ({
  page,
}) => {
  const pair = 'Comparison I have yet to check'
  const prompt = 'A question I have yet to finish'
  const writing = 'A saved paragraph about the cost of recognition.'
  const answer = page.getByRole('textbox', { name: 'Your explanation' })
  await page.goto('/#maps')
  await button(page, 'Add sample structure note').click()
  await button(page, 'Think').click()
  await answer.fill(pair)
  await answer.press('Escape')
  await page.keyboard.press('w')
  const editor = page.getByRole('textbox', { name: 'Your synthesis' })
  await editor.fill(writing)
  await expect(page.getByText('Saved locally', { exact: true })).toBeVisible()
  await editor.press('Escape')
  await button(page, 'Settings').click()
  await expect(drafts(page)).toContainText('1 unfinished draft in this tab')
  await expect(drafts(page)).toContainText('Open New')
  await expect(drafts(page)).toContainText('individual Flow and Studio')
  await expect(dialog(page)).not.toContainText(pair)
  await page.keyboard.press('Escape')
  await page.keyboard.press('a')
  await page.getByLabel('Front', { exact: true }).fill(prompt)
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  const count = 'Backups exclude 2 unfinished drafts in this tab.'
  await expect(drafts(page)).toContainText(count)
  await expect(dialog(page)).not.toContainText(prompt)
  const { file, data } = await downloadBackup(page)
  expect(data.boards?.find((b) => b.id === 'sample-train')?.draft).toBe(writing)
  for (const text of [pair, prompt]) expect(JSON.stringify(data)).not.toContain(text)

  await button(page, 'Verify backup and check storage').click()
  await expect(drafts(page)).toContainText(count)
  await select(page).setInputFiles(file)
  await check(page)
  await expect(dialog(page)).toContainText('Exact match.')
  await expect(drafts(page)).toContainText(count)
  for (const text of [pair, prompt]) await expect(dialog(page)).not.toContainText(text)
  await page.keyboard.press('Escape')
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume connection/ }).click()
  await expect(answer).toHaveValue(pair)
})

test('a downloaded file can be verified against the same library, with no writes and a mismatch after an edit', async ({
  page,
}) => {
  const copy = await open(page)
  await select(page).setInputFiles(copy)
  await expect(dialog(page).getByRole('heading', { name: 'Backup checks passed' })).toBeVisible()
  await expect(dialog(page).getByRole('row', { name: /Flashcards/ })).toHaveText('Flashcards1212')
  await check(page)
  await expect(dialog(page)).toContainText('Exact match.')
  await page.keyboard.press('Escape')
  await page.keyboard.press('n')
  await page.getByLabel('Note title').fill('Outside the older file')
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Written after exporting.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Main note saved', { exact: true })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Verify backup')
  await page.keyboard.press('Enter')
  await select(page).setInputFiles(copy)
  await expect(dialog(page).getByRole('row', { name: /Notes/ })).toHaveText('Notes1615')
  await check(page)
  await expect(dialog(page)).toContainText('The files differ.')
  await page.reload()
  await expect(page.getByText('Outside the older file').first()).toBeVisible()
})

test('a valid archive cannot vouch for a stale tab and a damaged file clears the prior result', async ({
  page,
  context,
}) => {
  const copy = await open(page)
  await select(page).setInputFiles(copy)
  await expect(dialog(page)).toContainText('Backup checks passed')
  const other = await context.newPage()
  await goToDesk(other)
  await other.keyboard.press('d')
  await other.getByLabel('Custom limit').fill('4')
  await button(other, 'Save plan').click()
  await expect(other.locator('.hero')).toContainText('4 flashcards to review')
  await other.close()
  await page.bringToFront()
  await check(page)
  await expect(dialog(page)).toContainText('The library changed')
  await expect(dialog(page)).not.toContainText('Exact match.')
  const buffer = Buffer.from(copy.buffer)
  buffer[buffer.length - 1] ^= 1
  await select(page).setInputFiles({ ...copy, buffer })
  await expect(dialog(page).getByRole('alert')).toContainText(/Invalid or incomplete/)
  await expect(button(page, 'Compare with library')).toHaveCount(0)
  await expect(dialog(page)).not.toContainText('Backup checks passed')
  await page.reload()
  await expect(page.locator('.hero')).toContainText('4 flashcards to review')
})

test('mobile backup check survives unavailable site estimates and reports denied persistence', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => {
          throw new Error('Not supported')
        },
        persisted: async () => false,
        persist: async () => false,
      },
    })
  })
  const copy = await open(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await button(page, 'Request persistent storage').click()
  await expect(dialog(page)).toContainText('didn’t grant persistence')
  await select(page).setInputFiles({ ...copy, name: 'many-notes-'.repeat(18) + '.lumen' })
  await expect(dialog(page)).toContainText('Backup checks passed')
  await expect
    .poll(() => dialog(page).evaluate((n) => n.scrollWidth - n.clientWidth))
    .toBeLessThanOrEqual(1)
  const report = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([])
  await check(page)
  await expect(dialog(page)).toContainText('Exact match.')
  await dialog(page).getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(button(page, 'Restore backup')).toBeVisible()
})

test('remembering an exact comparison is optional and separate from the backup itself', async ({
  page,
}) => {
  const file = await open(page)
  await select(page).setInputFiles(file)
  await expect(dialog(page)).toContainText('Backup checks passed')
  await expect(button(page, 'Remember check date')).toHaveCount(0)
  await check(page)
  await button(page, 'Remember check date').click()
  await expect(dialog(page)).toContainText('Check date saved on this device.')
  await page.keyboard.press('Escape')
  await page.reload()
  await button(page, 'Settings').click()
  const receipt = dialog(page).locator('.last-check')
  await expect(receipt).toContainText('Last exact backup match')
  await expect(receipt).not.toContainText('changed')
  expect((await downloadBackup(page)).file.buffer.equals(file.buffer)).toBe(true)
  await page.keyboard.press('Escape')
  await page.keyboard.press('d')
  await page.getByLabel('Custom limit').fill('4')
  await button(page, 'Save plan').click()
  await expect(page.locator('.hero')).toContainText('4 flashcards to review')
  await button(page, 'Settings').click()
  await expect(receipt).toContainText('Library changed')
  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded')).toBeVisible()
  await button(page, 'Settings').click()
  await expect(button(page, 'Export backup')).toBeEnabled()
  await expect(receipt).toHaveCount(0)
})

test('checking a file cannot remember a stale revision when another tab commits after comparison', async ({
  page,
  context,
}) => {
  const file = await open(page)
  await select(page).setInputFiles(file)
  await check(page)
  await expect(button(page, 'Remember check date')).toBeVisible()
  const other = await context.newPage()
  await goToDesk(other)
  await other.keyboard.press('d')
  await other.getByLabel('Custom limit').fill('4')
  await button(other, 'Save plan').click()
  await expect(other.locator('.hero')).toContainText('4 flashcards to review')
  await button(other, 'Settings').click()
  await expect(button(other, 'Restore backup')).toBeEnabled()
  await other.close()
  await page.bringToFront()
  await button(page, 'Remember check date').click()
  await expect(dialog(page)).toContainText('The library changed')
  await expect(button(page, 'Remember check date')).toHaveCount(0)
  await page.reload()
  await button(page, 'Settings').click()
  await expect(button(page, 'Export backup')).toBeEnabled()
  await expect(dialog(page)).not.toContainText('Last exact backup match')
})
