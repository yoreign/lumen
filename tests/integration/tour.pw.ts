import type { Page } from '@playwright/test'
import { expect, goToDesk, test } from './harness'
import { downloadBackup } from './download'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const tip = (p: Page) => p.getByRole('complementary', { name: 'Study guide tip' })
const guide = (p: Page) => p.getByRole('heading', { name: 'Study guide', exact: true })

test('the guided trial follows one idea through four real modes without recording practice grades', async ({
  page,
}) => {
  test.setTimeout(100_000)
  await goToDesk(page)
  await page.keyboard.press('g')
  await page.keyboard.press('t')
  await expect(guide(page)).toBeVisible()
  await expect(page.getByLabel('Starting note')).toHaveValue('idea-0')
  await page.keyboard.press('1')
  await button(page, 'Try practice').click()
  await expect(page.getByRole('region', { name: 'Practice', exact: true })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('3')
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
  await button(page, 'Guide').click()
  await expect(guide(page)).toBeVisible()
  await page.keyboard.press('2')
  await expect(page.locator('.atlas-panel h1')).toHaveText('Retrieval practice')
  await page.keyboard.press('q')
  await expect(page.getByLabel('Recalled ideas')).toBeFocused()
  await page.keyboard.press('Escape')
  await button(page, 'Guide').click()
  await expect(guide(page)).toBeVisible()
  await page.keyboard.press('3')
  await expect(page.getByRole('heading', { name: /What will you remember/ })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('main')).toContainText('Retrieval practice')
  await button(page, 'Guide').click()
  await expect(guide(page)).toBeVisible()
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'What makes a memory last?' })).toBeVisible()
  await expect(page.locator('.studio-item').filter({ hasText: 'Retrieval practice' })).toHaveCount(1)
  await page.keyboard.press('g')
  await page.keyboard.press('t')
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('4 of 4', { exact: true })).toBeVisible()
  await page.getByLabel('Starting note').selectOption('idea-1')
  await expect(page.getByText('0 of 4', { exact: true })).toBeVisible()
  await button(page, 'Read source').click()
  await expect(page.getByRole('region', { name: 'Reading area' })).toContainText('The spacing effect')
  await button(page, 'Guide').click()
  await expect(page.getByLabel('Starting note')).toHaveValue('idea-1')
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.logs).toHaveLength(0)
  expect(data.cards.some((c) => c.schedule)).toBe(false)
})

test('the guide works on a narrow screen in a personal library with no examples or cards', async ({
  page,
}) => {
  test.setTimeout(80_000)
  await goToDesk(page)
  await button(page, 'Settings').click()
  await button(page, 'Remove examples').click()
  await button(page, 'Remove examples').click()
  await expect(page.getByRole('heading', { name: 'Build your first deck' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 705 })
  await button(page, 'Toggle sidebar').click()
  await button(page, 'Study guide').click()
  await expect(button(page, 'Open Desk')).toBeDisabled()
  await button(page, 'Create a note').click()
  const heading = 'The effect of a longer delay'
  await page.getByRole('textbox', { name: 'Note title' }).fill(heading)
  await page.getByRole('textbox', { name: 'Note', exact: true }).fill('A sensor sees old conditions.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByLabel('Starting note').locator('option:checked')).toHaveText(heading)
  const overflow = () =>
    page.evaluate(() =>
      Math.max(
        ...Array.from(document.querySelectorAll('main,.tour,.tour-choice,.tour-copy,.tour-ribbon')).map(
          (x) => x.scrollWidth - x.clientWidth,
        ),
      ),
    )
  await expect.poll(overflow).toBeLessThanOrEqual(1)
  await button(page, 'Open Desk').click()
  await expect(tip(page)).toContainText('Make a question')
  await expect.poll(overflow).toBeLessThanOrEqual(1)
  await button(page, 'Make a card').click()
  await expect(page.getByLabel('Back', { exact: true })).toHaveValue('A sensor sees old conditions.')
  await page.keyboard.press('Escape')
  await button(page, 'Guide').click()
  await button(page, 'Add to Studio').click()
  await page.getByPlaceholder('What am I trying to find out?').fill('How does delay cause overshoot?')
  await expect(page.getByLabel('Open the board after adding')).toBeChecked()
  await button(page, 'Add to board').click()
  await expect(page.getByRole('heading', { name: 'How does delay cause overshoot?' })).toBeVisible()
  await expect(page.locator('.studio-item').filter({ hasText: heading })).toHaveCount(1)
  await button(page, 'Hide study guide tip').click()
  await expect(tip(page)).toHaveCount(0)
})

test('guided Desk stays ungraded on Space and R, and deliberately leaving restores scheduled review', async ({
  page,
}) => {
  await page.goto('/#tour')
  await expect(guide(page)).toBeVisible()
  await page.keyboard.press('1')
  const trial = page.getByText('Guided practice', { exact: true })
  await expect(trial).toBeVisible()
  await page.reload()
  const practice = page.getByRole('region', { name: 'Practice', exact: true })
  for (const key of ['Space', 'r']) {
    await expect(trial).toBeVisible()
    await page.keyboard.press(key)
    await expect(practice).toBeVisible()
    await page.keyboard.press('Space')
    await page.keyboard.press('3')
    await button(page, 'Done').click()
  }
  await expect(trial).toBeVisible()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  expect(data.logs).toHaveLength(0)
  expect(data.cards.every((c) => !c.schedule)).toBe(true)
  await page.keyboard.press('Escape')
  await button(page, 'Hide study guide tip').click()
  await expect(page.getByRole('heading', { name: '12 cards to review' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('region', { name: 'Review', exact: true })).toBeVisible()
  await expect(tip(page)).toHaveCount(0)
})
