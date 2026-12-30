import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { downloadBackup } from './download'
import { expect, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page) => page.getByRole('textbox', { name: 'Your answer' })
const compare = (page: Page) => button(page, 'Compare text')
const prompt = 'Name the term for sample '

async function review(page: Page, answers: string[]) {
  await page.goto('/#cards')
  for (const [i, answer] of answers.entries()) {
    await button(page, 'Create flashcard').click()
    await page.getByLabel('Front', { exact: true }).fill(prompt + (i + 1))
    const back = page.getByLabel('Back', { exact: true })
    await back.fill(answer)
    await back.press('Control+Enter')
    await expect(back).toHaveCount(0)
  }
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(prompt)
  await button(page, 'Review now ' + answers.length).click()
  await expect(button(page, 'Type answer')).toBeVisible()
  await page.keyboard.press('t')
  await expect(input(page)).toBeFocused()
}

test('typed feedback is opt-in after reveal, preserves the grade and time, and stays out of backups', async ({
  page,
}) => {
  const now = Date.UTC(2026, 9, 21, 12)
  await page.clock.setFixedTime(new Date(now))
  await review(page, ['Café'])
  const typed = 'Cafø77'
  await input(page).fill(typed)
  await input(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(input(page)).toHaveValue(typed)
  await expect(compare(page)).toHaveCount(0)
  await expect(page.locator('.lc-review')).not.toContainText('Café')
  await page.clock.setFixedTime(new Date(now + 4_500))
  await input(page).press('Enter')
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.lc-solution mark')).toHaveCount(0)
  await page.clock.setFixedTime(new Date(now + 38_000))
  await page.keyboard.press('t')
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.lc-response mark')).toHaveText('ø77')
  await expect(page.locator('.lc-answer-copy mark')).toHaveText('é')
  await expect(page.locator('.lc-solution [role=status]')).toContainText(
    'First difference at character 4',
  )
  await compare(page).press('Enter')
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Space')
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('4')
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
  await page.keyboard.press('z')
  await expect(page.locator('.lc-response p')).toHaveText(typed)
  await expect(page.locator('.lc-answer-copy mark')).toHaveText('é')
  await page.keyboard.press('1')
  await button(page, 'Practice misses').click()
  await input(page).fill('Cafe\u0301')
  await input(page).press('Enter')
  await expect(compare(page)).toHaveAttribute('aria-pressed', 'false')
  await compare(page).click()
  await expect(page.locator('.lc-solution [role=status]')).toHaveText('Same text')
  await expect(page.locator('.lc-solution mark')).toHaveCount(0)
  await page.keyboard.press('3')
  await button(page, 'Done').click()
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const id = data.cards.find((c) => c.front === prompt + '1')!.id
  expect(data.logs.filter((l) => l.cardId === id)).toEqual([
    expect.objectContaining({ grade: 1, elapsed: 4_500, at: now + 38_000 }),
  ])
  expect(JSON.stringify(data)).not.toContain(typed)
})

test('toggling once covers this pass, editing clears old text and a mental reveal has no toggle', async ({
  page,
}) => {
  await review(page, ['Tokyo', 'Tokyo', 'Tokyo'])
  await input(page).fill('Tokio')
  await input(page).press('Enter')
  await page.keyboard.press('t')
  await expect(page.locator('.lc-response mark')).toHaveText('i')
  await page.keyboard.press('Space')
  await expect(input(page)).toHaveValue('')
  await input(page).fill('Toko')
  await input(page).press('Enter')
  await expect(page.locator('.lc-answer-copy mark')).toHaveText('y')
  await page.keyboard.press('e')
  const back = page.getByLabel('Back', { exact: true })
  await back.fill('Kyoto')
  await back.press('Control+Enter')
  await expect(input(page)).toHaveValue('')
  await expect(compare(page)).toHaveCount(0)
  await expect(page.locator('.lc-review')).not.toContainText('Toko')
  await input(page).fill('Kyoto')
  await input(page).press('Enter')
  await expect(page.locator('.lc-solution [role=status]')).toHaveText('Same text')
  await page.keyboard.press('3')
  await input(page).press('Escape')
  await page.keyboard.press('Space')
  await expect(page.locator('.lc-answer-copy p')).toHaveText('Tokyo')
  await expect(compare(page)).toHaveCount(0)
})

test('blank, multiline, long and mathematical responses keep ordinary review', async ({ page }) => {
  await review(page, ['A', 'B', 'C', 'D'])
  for (const typed of [' ', 'a\nb', 'x'.repeat(81), String.raw`\(2x\)`]) {
    await input(page).fill(typed)
    await input(page).press('Enter')
    await expect(button(page, 'Edit flashcard')).toBeVisible()
    await expect(page.locator('.lc-answer-copy')).toBeVisible()
    await expect(compare(page)).toHaveCount(0)
    await page.keyboard.press('t')
    await page.keyboard.press('3')
  }
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible()
})

test('a phone shows RTL and joined emoji differences in day and night modes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lumen-appearance', 'system'))
  await review(page, ['אבג 👩🏽‍🎓'])
  await page.setViewportSize({ width: 320, height: 650 })
  await input(page).fill('אדג 👩🏽‍🔬')
  await input(page).press('Enter')
  await compare(page).click()
  await expect(page.locator('.lc-response p')).toHaveCSS('direction', 'rtl')
  await expect(page.locator('.lc-response mark')).toHaveText(['ד', '👩🏽‍🔬'])
  await expect(page.locator('.lc-answer-copy mark')).toHaveText(['ב', '👩🏽‍🎓'])
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveAttribute(
      'data-appearance',
      colorScheme === 'dark' ? 'night' : 'day',
    )
    await page.locator('.lc-review').evaluate(async (root) => {
      await document.fonts.ready
      await Promise.allSettled(root.getAnimations({ subtree: true }).map((a) => a.finished))
    })
    await expect(compare(page)).toBeInViewport()
    await expect(page.locator('.lc-text-status')).toBeInViewport()
    expect(
      await page
        .locator('.lc-review,.lc-stage,.lc-sheet,.lc-solution,.lc-solution p')
        .evaluateAll((els) =>
          els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        ),
    ).toEqual([])
    const report = await new AxeBuilder({ page })
      .include('.lc-solution')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(report.violations.map((v) => v.id)).toEqual([])
  }
})
