import type { Page } from '@playwright/test'
import { expect, test } from './harness'

async function openCards(page: Page) {
  await page.goto('/#cards')
  await expect(page.getByRole('button', { name: 'Review now 12' })).toBeVisible()
  return page.getByRole('form', { name: 'Short review' })
}

async function grade(page: Page, rating: '1' | '4') {
  await page.keyboard.press('Space')
  await page.keyboard.press(rating)
}

test('short review respects the deck and cap across batches, undo and burial', async ({ page }) => {
  const panel = await openCards(page)
  await page.keyboard.press('s')
  await expect(panel.getByRole('radio', { name: '5' })).toBeFocused()
  await expect(panel.getByRole('status')).toContainText('0 reviews · 5 new')
  await page.keyboard.press('ArrowRight')
  await expect(panel.getByRole('radio', { name: '10' })).toBeChecked()
  await expect(panel.getByRole('status')).toContainText('0 reviews · 10 new')
  await page.keyboard.press('Tab')
  await expect(panel.getByLabel('New flashcard limit')).toBeFocused()
  await panel.getByLabel('New flashcard limit').selectOption('2')
  await page.keyboard.press('Tab')
  const deck = panel.getByLabel('Deck', { exact: true })
  await expect(deck).toBeFocused()
  await deck.selectOption('Memory')
  await expect(panel.getByRole('status')).toContainText('3 more ready')
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('button', { name: 'Start 2 flashcards' })).toBeFocused()
  await page.keyboard.press('Enter')
  const review = page.getByRole('region', { name: 'Review', exact: true })
  const summary = page.getByRole('region', { name: 'Review summary' })
  await expect(review.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2')
  await expect(review.getByText('Memory', { exact: true })).toBeVisible()
  await grade(page, '4')
  await grade(page, '4')
  await expect(summary.getByRole('status')).toHaveText('3 flashcards left in this queue.')
  await page.keyboard.press('z')
  await expect(review.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('4')
  await summary.getByRole('button', { name: 'Next 2 flashcards' }).click()
  await expect(review.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2')
  await grade(page, '4')
  await grade(page, '4')
  await expect(summary.getByRole('status')).toHaveText('1 flashcard left in this queue.')
  await summary.getByRole('button', { name: 'Next 1 flashcard' }).click()
  await expect(review.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
  await page.keyboard.press('b')
  await expect(summary.getByText(/1 buried until tomorrow/)).toBeVisible()
  await expect(summary.getByRole('status')).toHaveText('Nothing else is due in this queue.')
  await summary.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Review now 7' })).toBeVisible()
})

test('a reviews-only batch waits for a real miss, preserves flags and offers untracked practice', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 8, 17, 10) })
  const panel = await openCards(page)
  await page.keyboard.press('s')
  const cap = panel.getByLabel('New flashcard limit')
  await cap.selectOption('0')
  await expect(panel.getByRole('button', { name: 'Start review' })).toBeDisabled()
  await cap.selectOption('1')
  await panel.getByRole('button', { name: 'Start 1 flashcard' }).click()
  const question = page.getByRole('region', { name: 'Review', exact: true }).getByRole('heading')
  const prompt = await question.innerText()
  await page.keyboard.press('f')
  await grade(page, '1')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('heading', { name: 'Flashcards' })).toBeVisible()
  await page.keyboard.press('s')
  await cap.selectOption('0')
  await expect(panel.getByRole('button', { name: 'Start review' })).toBeDisabled()
  await page.clock.fastForward(61_000)
  await expect(panel.getByRole('status')).toContainText('1 review · 0 new')
  await panel.getByRole('button', { name: 'Start 1 flashcard' }).click()
  await expect(question).toHaveText(prompt)
  await expect(page.getByRole('button', { name: 'Flag flashcard' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await grade(page, '1')
  const summary = page.getByRole('region', { name: 'Review summary' })
  await expect(summary.getByRole('status')).toContainText(
    '11 flashcards left in this queue. Only new flashcards remain.',
  )
  await expect(summary.getByRole('button', { name: /^Next/ })).toHaveCount(0)
  await summary.getByRole('button', { name: 'Practice misses' }).click()
  await expect(
    page.getByRole('region', { name: 'Practice', exact: true }).getByRole('heading'),
  ).toHaveText(prompt)
  await grade(page, '4')
  await expect(summary.getByText('Your review schedule is unchanged.')).toBeVisible()
  await summary.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Browse flashcards', exact: true }).click()
  await page.getByLabel('Filter by status').selectOption('Repeated misses')
  await page.getByRole('button', { name: 'Short review', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Start review' })).toBeDisabled()
  await page.clock.fastForward(61_000)
  await expect(panel.getByRole('status')).toContainText('1 review · 0 new')
  await page.getByLabel('Filter by status').selectOption('Flagged')
  await panel.getByRole('button', { name: 'Start 1 flashcard' }).click()
  await expect(question).toHaveText(prompt)
})

test('search, deck and status filters compose without scheduling a suspended card', async ({ page }) => {
  const panel = await openCards(page)
  await page.keyboard.press('s')
  await panel.getByLabel('Deck', { exact: true }).selectOption('Memory')
  await panel.getByLabel('New flashcard limit').selectOption('2')
  const search = page.getByRole('textbox', { name: 'Search flashcards' })
  await search.pressSequentially('checking it again')
  await expect(search).toBeFocused()
  await expect(page.getByLabel('Filter by deck')).toHaveValue('Memory')
  await expect(panel.getByLabel('New flashcard limit')).toHaveValue('2')
  await expect(panel.getByRole('button', { name: 'Start 1 flashcard' })).toBeEnabled()
  const row = page.getByRole('button', { name: /checking it again/ })
  await row.click()
  await page.getByRole('button', { name: 'Flag', exact: true }).click()
  await page.getByLabel('Filter by status').selectOption('Flagged')
  await row.click()
  await page.getByRole('button', { name: 'Suspend', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Start review' })).toBeDisabled()
  await expect(panel.getByRole('status')).toHaveText('No flashcards are due in this selection.')
})

test('short review has a visible start button on compact screens and Escape restores focus', async ({
  page,
}) => {
  const panel = await openCards(page)
  const toggle = page.getByRole('button', { name: 'Short review', exact: true })
  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    await toggle.click()
    await expect(panel.getByRole('button', { name: 'Start 5 flashcards' })).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(toggle).toBeFocused()
  }
  await page.keyboard.press('s')
  await expect(panel.getByRole('radio', { name: '5' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '5')
})
