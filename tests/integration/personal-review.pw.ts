import type { Page } from '@playwright/test'
import { expect, test } from './harness'

const prompt = 'What does albedo measure?'
const hero = (p: Page) => p.locator('.hero')
const review = (p: Page) => p.getByRole('region', { name: 'Review', exact: true })

async function planFive(page: Page) {
  await page.goto('/#desk')
  await expect(hero(page)).toBeVisible()
  await page.keyboard.press('d')
  const input = page.getByLabel('Custom limit')
  await input.fill('5')
  await input.press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(hero(page).getByRole('heading')).toHaveText('5 flashcards to review')
  await expect(hero(page)).not.toContainText('new examples')
}

async function addClimateCard(page: Page) {
  await page.keyboard.press('a')
  await page.getByLabel('Deck', { exact: true }).fill('Climate')
  await page.getByRole('textbox', { name: 'Front', exact: true }).fill(prompt)
  const back = page.getByRole('textbox', { name: 'Back', exact: true })
  await back.fill('Reflectivity')
  await back.press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(hero(page)).toContainText('8 in reserve')
}

test('Desk leads with a new personal card and can leave the examples for later across reload', async ({
  page,
}) => {
  await planFive(page)
  await addClimateCard(page)
  await expect(hero(page)).toContainText('4 new examples')
  for (const key of ['Space', 'r']) {
    await hero(page).getByRole('heading').click()
    await page.keyboard.press(key)
    await expect(review(page).getByRole('heading')).toHaveText(prompt)
    await expect(review(page).getByRole('progressbar')).toHaveAttribute('aria-valuemax', '5')
    await page.keyboard.press('Escape')
    await expect(hero(page)).toBeVisible()
  }
  await page.setViewportSize({ width: 320, height: 712 })
  const mine = hero(page).getByRole('button', { name: /Review mine 1 flashcard/ })
  await expect(mine).toBeVisible()
  expect(await hero(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await mine.press('Enter')
  await expect(review(page).getByRole('heading')).toHaveText(prompt)
  await page.reload()
  await expect(review(page).getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review now' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(hero(page).getByRole('heading')).toHaveText('4 flashcards to review')
  await expect(hero(page)).toContainText('4 new examples')
  await expect(mine).toHaveCount(0)
})

test('leaving new examples for later still brings back an example that is due again', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 9, 21, 14) })
  await planFive(page)
  await hero(page)
    .getByRole('button', { name: /Start review/ })
    .click()
  const heading = review(page).getByRole('heading')
  const first = await heading.innerText()
  await page.keyboard.press('Space')
  await page.keyboard.press('1')
  await expect(heading).not.toHaveText(first)
  await page.keyboard.press('Escape')
  await expect(hero(page)).toBeVisible()
  await addClimateCard(page)
  await page.clock.fastForward(61_000)
  await expect(hero(page)).toContainText('3 new examples')
  await hero(page)
    .getByRole('button', { name: /Review mine \+ scheduled 2 flashcards/ })
    .click()
  await expect(heading).toHaveText(first)
  await expect(review(page).getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2')
  await page.keyboard.press('Space')
  await page.keyboard.press('4')
  await expect(heading).toHaveText(prompt)
  await page.keyboard.press('z')
  await expect(heading).toHaveText(first)
})
