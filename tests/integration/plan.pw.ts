import { withBlockedWrite } from './blocked'
import type { Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { test, expect, goToDesk } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const hero = (p: Page) => p.locator('.hero')
const plan = (p: Page) => p.getByRole('dialog')
test('Desk plans introductions, shows later learning steps and restores the allowance at local midnight', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 8, 17, 10) })
  await goToDesk(page)
  await page.keyboard.press('d')
  await expect(plan(page).getByRole('heading', { name: 'Set your pace' })).toBeVisible()
  await expect(plan(page).getByText('12 ready now')).toBeVisible()
  const input = page.getByLabel('Custom limit')
  await expect(input).toBeFocused()
  await input.fill('1')
  await expect(plan(page).getByText('1 ready now')).toBeVisible()
  await input.press('Control+Enter')
  await expect(hero(page).getByRole('heading')).toHaveText('1 flashcard to review')
  await expect(button(page, '11 in reserve')).toBeVisible()
  await page.reload()
  await expect(hero(page).getByRole('heading')).toHaveText('1 flashcard to review')
  await page.keyboard.press('Space')
  await expect(page.getByRole('region', { name: 'Review', exact: true })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('1')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await button(page, 'Done').click()
  await expect(hero(page)).toContainText('1 due later today')
  await button(page, 'Daily review plan').click()
  await expect(plan(page).getByText('1 introduced today · 11 in reserve')).toBeVisible()
  await button(page, 'Pause').click()
  await button(page, 'Save plan').click()
  await page.clock.fastForward(61_000)
  await expect(hero(page).getByRole('heading')).toHaveText('1 flashcard to review')
  await button(page, 'Daily review plan').click()
  await expect(plan(page)).toContainText('1 scheduled · 0 new')
  await input.fill('1')
  await button(page, 'Save plan').click()
  await page.clock.fastForward(15 * 60 * 60_000)
  await expect(hero(page).getByRole('heading')).toHaveText('2 flashcards to review')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.dailyNew).toBe(1)
  expect(data.logs).toHaveLength(1)
  expect(data.logs[0].introduced).toBe(true)
})

test('compact daily plan has explicit invalid, paused and unlimited states with keyboard access', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 712 })
  await goToDesk(page)
  await button(page, 'Toggle sidebar').click()
  await button(page, 'Settings').click()
  await button(page, 'Night').click()
  await plan(page)
    .getByRole('button', { name: /Daily review plan/ })
    .click()
  const input = page.getByLabel('Custom limit')
  await input.fill('-1')
  await expect(plan(page).getByRole('alert')).toBeVisible()
  await expect(button(page, 'Save plan')).toBeDisabled()
  await input.fill('1000')
  await input.press('Control+Enter')
  await expect(button(page, 'Save plan')).toBeDisabled()
  await button(page, 'Pause').click()
  await expect(input).toHaveValue('0')
  await expect(plan(page)).toContainText('0 ready now')
  await expect
    .poll(() => plan(page).evaluate((n) => n.scrollWidth - n.clientWidth))
    .toBeLessThanOrEqual(1)
  const result = await new AxeBuilder({ page })
    .include('dialog')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    result.violations
      .filter((x) => x.impact === 'critical' || x.impact === 'serious')
      .map((x) => [x.id, x.nodes.map((y) => y.target)]),
  ).toEqual([])
  await button(page, 'Save plan').click()
  await expect(hero(page).getByRole('heading')).toHaveText('Daily plan complete')
  await button(page, '12 new flashcards in reserve').click()
  await button(page, 'All').click()
  await expect(plan(page).getByText('12 ready now')).toBeVisible()
  await button(page, 'Save plan').click()
  // Reload as soon as the plan commits, even on a slow IndexedDB write.
  await expect(plan(page)).toHaveCount(0)
  await expect(hero(page).getByRole('heading')).toHaveText('12 flashcards to review')
  await page.reload()
  await expect(hero(page).getByRole('heading')).toHaveText('12 flashcards to review')
  await button(page, 'Daily review plan').click()
  await expect(button(page, 'All')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Cancel').click()
})

test('a blocked plan preserves the prior count until a durable save, then survives immediate reload', async ({
  page,
}) => {
  await goToDesk(page)
  await page.keyboard.press('d')
  const input = page.getByLabel('Custom limit')
  await input.fill('3')
  await withBlockedWrite(page, async () => {
    await input.press('Control+Enter')
    await expect(plan(page).getByRole('status').filter({ hasText: 'Saving plan…' })).toHaveText(
      'Saving plan…',
    )
    await page.keyboard.press('Escape')
    await expect(plan(page)).toBeVisible()
    await expect(input).toBeDisabled()
    await expect(hero(page).getByRole('heading')).toHaveText('12 flashcards to review')
  })
  await expect(hero(page).getByRole('heading')).toHaveText('3 flashcards to review')
  await page.reload()
  await expect(hero(page).getByRole('heading')).toHaveText('3 flashcards to review')
})

test('a rejected daily limit stays editable and can be retried without leaving the review', async ({
  page,
}) => {
  await goToDesk(page)
  await page.keyboard.press('Space')
  const review = page.getByRole('region', { name: 'Review', exact: true })
  await expect(review).toBeVisible()
  const first = await review.getByRole('heading').first().innerText()
  await page.keyboard.press('Space')
  await expect(review.getByRole('button', { name: /Good/ })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Daily review plan')
  await page.keyboard.press('Enter')
  const input = page.getByLabel('Custom limit')
  await input.fill('5')
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'working' && key === 'dailyNew') {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Full', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await button(page, 'Save plan').click()
  await expect(plan(page).getByRole('alert')).toContainText('previous limit still applies')
  await expect(input).toHaveValue('5')
  await input.press('Control+Enter')
  await expect(plan(page)).not.toBeVisible()
  await expect(review.getByRole('heading').first()).toHaveText(first)
  await expect(review.getByRole('button', { name: /Good/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(hero(page).getByRole('heading')).toHaveText('5 flashcards to review')
})
