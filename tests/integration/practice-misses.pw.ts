import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, goToDesk, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function grade(page: Page, rating: '1' | '4') {
  await page.keyboard.press('Space')
  await page.keyboard.press(rating)
}

async function buryRepeat(page: Page, secondRating: '1' | '4') {
  await page.clock.install({ time: new Date(2026, 8, 17, 10) })
  await goToDesk(page)
  await page.keyboard.press('d')
  const limit = page.getByLabel('Custom limit')
  await limit.fill('2')
  await limit.press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('g')
  await page.keyboard.press('c')
  await button(page, 'Review now 2').click()
  const prompt = page.getByRole('region', { name: 'Review', exact: true }).getByRole('heading')
  const first = await prompt.innerText()
  await grade(page, '1')
  await expect(prompt).not.toHaveText(first)
  const second = await prompt.innerText()
  await page.clock.fastForward(61_000)
  await grade(page, secondRating)
  await expect(prompt).toHaveText(first)
  await page.keyboard.press('b')
  const summary = page.getByRole('region', { name: 'Review summary' })
  await expect(summary).toContainText('2 flashcards reviewed · 1 buried until tomorrow')
  return { first, second, prompt, summary }
}

test('burying the only miss keeps undo available without offering an empty practice pass', async ({
  page,
}) => {
  const { first, prompt, summary } = await buryRepeat(page, '4')
  await expect(button(page, 'Practice misses')).toHaveCount(0)
  await expect(button(page, 'Undo last action')).toBeVisible()
  await page.keyboard.press('z')
  await expect(prompt).toHaveText(first)
  await grade(page, '4')
  await expect(summary).toContainText('2 flashcards reviewed · 3 attempts')
  // A later success still leaves the original miss available to practice.
  await button(page, 'Practice misses').click()
  await expect(page.getByRole('region', { name: 'Practice' }).getByRole('heading')).toHaveText(first)
})

test('a mixed replay stays limited to the eligible miss across midnight and reload', async ({
  page,
}) => {
  const { second } = await buryRepeat(page, '1')
  await button(page, 'Practice misses').click()
  const practice = page.getByRole('region', { name: 'Practice', exact: true })
  await expect(practice.getByRole('heading')).toHaveText(second)
  await expect(practice.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
  await page.clock.fastForward(15 * 60 * 60_000)
  await page.reload()
  await expect(practice.getByRole('heading')).toHaveText(second)
  await expect(practice.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
  await grade(page, '4')
  await expect(page.getByRole('heading', { name: 'Practice complete' })).toBeVisible()
  await button(page, 'Done').click()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.logs.map((log) => log.grade)).toEqual([1, 1])
})

test('a clock rollback just before activation preserves the summary and undo', async ({ page }) => {
  const { first, prompt, summary } = await buryRepeat(page, '4')
  const replay = button(page, 'Practice misses')
  await expect(replay).toHaveCount(0)
  await page.clock.pauseAt(new Date(2026, 8, 18, 1))
  await expect(replay).toBeVisible()
  // The burial applies again before the summary clock gets its next tick.
  await page.clock.setSystemTime(new Date(2026, 8, 17, 12))
  await replay.press('Enter')
  await expect(summary).toContainText('2 flashcards reviewed · 1 buried until tomorrow')
  await page.keyboard.press('z')
  await expect(prompt).toHaveText(first)
})
