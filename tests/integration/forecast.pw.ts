import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect, goToDesk } from './harness'
import { downloadBackup } from './download'
import { withBlockedWrite } from './blocked'

const now = Date.UTC(2027, 2, 13, 21, 32, 0)
const day = 24 * 60 * 60 * 1000
const cue = 'Why did the musician feel ready?'
const reference = 'The score supplied cues that the musician needed to retrieve alone.'
const response = 'The score gave cues.'
const modal = (p: Page) => p.getByRole('dialog', { name: 'One-day check' })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const radio = (p: Page, name: string) => p.getByRole('radio', { name, exact: true })
const textbox = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true })
async function start(p: Page) {
  await p.clock.setFixedTime(new Date(now))
  await p.goto('/#notes/idea-0')
  await expect(p.getByRole('article')).toBeVisible()
  await p.keyboard.press('q')
  await expect(textbox(p, 'Question')).toBeFocused()
  await textbox(p, 'Question').fill(cue)
  await textbox(p, 'Reference answer').fill(reference)
  await expect(modal(p).getByRole('button', { name: /Save prediction/ })).toBeDisabled()
  await radio(p, 'Likely').check()
  await p.keyboard.press('Control+Enter')
  await expect(modal(p)).toContainText('Prediction saved')
  await expect(modal(p)).not.toContainText(cue)
  await expect(modal(p)).not.toContainText(reference)
  await expect(modal(p)).not.toContainText('Likely')
  await p.keyboard.press('Escape')
  await p.keyboard.press('g')
  await p.keyboard.press('d')
  await expect(p.locator('.check-reminder')).toContainText('Opens')
}
async function ready(p: Page, elapsed = day) {
  await p.clock.setFixedTime(new Date(now + elapsed))
  await p.keyboard.press('q')
  await button(p, 'Show question').click()
  await expect(textbox(p, 'Answer from memory')).toBeFocused()
  await expect(modal(p)).toContainText(cue)
  await expect(modal(p)).not.toContainText(reference)
  await expect(modal(p)).not.toContainText('Likely')
}
async function safeScreen(p: Page) {
  await expect
    .poll(() => modal(p).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  const result = await new AxeBuilder({ page: p })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    result.violations
      .filter((v) => v.impact === 'critical' || v.impact === 'serious')
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([])
}

test('the one-day check keeps both reveals behind durable writes and counts once', async ({ page }) => {
  test.setTimeout(120000)
  await start(page)
  await expect(page.locator('.desk-notes')).not.toContainText('Retrieval practice')
  await expect(page.locator('.hero')).toContainText('12 flashcards to review')
  await page.clock.setFixedTime(new Date(now + day - 1))
  await page.keyboard.press('q')
  await expect(modal(page)).toContainText('Prediction saved')
  await expect(button(page, 'Show question')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await ready(page)
  await page.reload()
  await expect(page.locator('.check-reminder')).toContainText('Resume your answer')
  await page.keyboard.press('q')
  const answer = textbox(page, 'Answer from memory')
  await answer.fill(response)
  await page.keyboard.press('Escape')
  await button(page, 'Keep editing').click()
  await expect(answer).toHaveValue(response)
  await withBlockedWrite(page, async () => {
    await answer.press('Control+Enter')
    await expect(modal(page).getByRole('status')).toHaveText('Saving…')
    await expect(modal(page)).not.toContainText(reference)
    await expect(answer).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(modal(page)).toBeVisible()
  })
  await expect(modal(page)).toContainText(reference)
  await expect(modal(page)).toContainText(response)
  await expect(modal(page)).not.toContainText('Likely')
  await radio(page, 'Partial').check()
  await expect(modal(page).getByRole('button', { name: /See prediction/ })).toBeDisabled()
  await radio(page, 'No extra study or help').check()
  await withBlockedWrite(page, async () => {
    await page.keyboard.press('Control+Enter')
    await expect(modal(page).getByRole('status')).toBeVisible()
    await expect(modal(page)).not.toContainText('Likely')
    await page.keyboard.press('Control+Enter')
  })
  await expect(modal(page)).toContainText('Likely')
  await expect(modal(page)).toContainText('After 24h')
  await page.reload()
  await expect(page.locator('.check-reminder')).toContainText('See your result')
  await page.keyboard.press('q')
  await modal(page).getByText('All checks · 1').click()
  await expect(modal(page).getByRole('row', { name: /Likely/ })).toHaveText('Likely0101')
  await button(page, 'Done').click()
  await expect(page.locator('.check-reminder')).toHaveCount(0)
  await expect(page.locator('.hero')).toContainText('12 flashcards to review')
  await button(page, 'Settings').click()
  const { data, file } = await downloadBackup(page)
  expect(file.buffer.subarray(0, 8).toString()).toBe('LUMEN-9\n')
  expect(data.forecast?.active).toBeUndefined()
  expect(data.forecast?.totals.byPrediction.likely.partial).toBe(1)
  expect(JSON.stringify(data.forecast)).not.toContain(cue)
  expect(data.logs).toHaveLength(0)
  expect(data.cards).toHaveLength(12)
  await page.keyboard.press('Escape')
  await page.keyboard.press('q')
  await modal(page).getByText('Clear all scores').click()
  await button(page, 'Confirm clear scores').click()
  await expect(modal(page)).toHaveCount(0)
  await page.reload()
  await button(page, 'Settings').click()
  expect((await downloadBackup(page)).data.forecast).toBeUndefined()
})

test('an interrupted one-day response can be retried and a 48-hour answer stays separate on a phone', async ({
  page,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  await ready(page, 2 * day - 10)
  await safeScreen(page)
  await page.clock.setFixedTime(new Date(now + 2 * day))
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'working' && key === 'forecast') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Full', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await button(page, 'I don’t recall').click()
  await expect(modal(page).getByRole('alert')).toContainText('Couldn’t save')
  await expect(modal(page)).not.toContainText(reference)
  await button(page, 'I don’t recall').click()
  await expect(modal(page)).toContainText('will count as missed')
  await expect(modal(page)).not.toContainText('Likely')
  await radio(page, 'Studied it again').check()
  await safeScreen(page)
  await modal(page)
    .getByRole('button', { name: /See prediction/ })
    .click()
  await expect(modal(page)).toContainText('48 hours or more')
  await modal(page).getByText('All checks · 1').click()
  await expect(modal(page)).toContainText('include 1 late, 0 after extra study')
  await expect(modal(page).getByRole('row', { name: /Likely/ })).toHaveText('Likely0000')
  await safeScreen(page)
  await button(page, 'Create flashcard').click()
  await expect(page.getByLabel('Front', { exact: true })).toHaveValue(cue)
  await expect(page.getByLabel('Back', { exact: true })).toHaveValue(reference)
  await expect(page.getByRole('combobox', { name: 'Linked note', exact: true })).toHaveValue('idea-0')
})

test('a one-day prediction survives replacement while a stale tab cannot commit a different attempt', async ({
  page,
  context,
}) => {
  await start(page)
  await button(page, 'Settings').click()
  const { file } = await downloadBackup(page)
  await page.keyboard.press('Escape')
  await page.keyboard.press('q')
  await modal(page).getByText('Discard this check').click()
  await button(page, 'Confirm discard').click()
  await expect(page.locator('.check-reminder')).toHaveCount(0)
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles(file)
  await expect(page.getByRole('dialog')).toContainText('restores your one-day check')
  await button(page, 'Restore backup').click()
  await expect(page.locator('.check-reminder')).toContainText('Opens')
  await ready(page)
  const second = await context.newPage()
  await second.clock.setFixedTime(new Date(now + day + 90))
  await goToDesk(second)
  await second.keyboard.press('q')
  await textbox(second, 'Answer from memory').fill('First submission.')
  await second.keyboard.press('Control+Enter')
  await expect(modal(second)).toContainText(reference)
  await page.bringToFront()
  await textbox(page, 'Answer from memory').fill('Stale submission.')
  await page.keyboard.press('Control+Enter')
  await expect(modal(page).getByRole('alert')).toContainText('library changed')
  await expect(modal(page)).not.toContainText(reference)
  await second.close()
  await page.reload()
  await expect(page.locator('.check-reminder')).toContainText('Compare your answer')
  await page.keyboard.press('q')
  await expect(modal(page)).toContainText('First submission.')
  await expect(modal(page)).not.toContainText('Stale submission.')
})

test('export identifies deleted history and saved answers, and leaves an unfinished card in the original tab', async ({
  page,
}) => {
  await start(page)
  await ready(page)
  await textbox(page, 'Answer from memory').fill(response)
  await page.keyboard.press('Control+Enter')
  await expect(modal(page)).toContainText(reference)
  await page.keyboard.press('Escape')
  await page.goto('/#notes/idea-1')
  await button(page, 'Delete main note').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete main note' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('a')
  const privateDraft = 'Question only in this tab'
  await page.getByLabel('Front', { exact: true }).fill(privateDraft)
  await page.keyboard.press('Escape')
  await button(page, 'Settings').click()
  await expect(page.getByRole('dialog')).toContainText(
    /unencrypted.*deleted reference entries.*drafts stay in this tab/i,
  )
  const { data } = await downloadBackup(page)
  expect(data.noteHistory?.some((h) => h.kind === 'delete' && h.note.id === 'idea-1')).toBe(true)
  expect(data.forecast?.active).toMatchObject({ phase: 'grading', response, reference })
  expect(JSON.stringify(data)).not.toContain(privateDraft)
  await page.keyboard.press('Escape')
  await button(page, 'New').click()
  await page.getByRole('button', { name: /Resume flashcard/ }).click()
  await expect(page.getByLabel('Front', { exact: true })).toHaveValue(privateDraft)
})
