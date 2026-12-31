import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, goToDesk, test, openWorkspace } from './harness'

test('global search focuses immediately, scopes keys to the dialog, and navigates results', async ({
  page,
}) => {
  await goToDesk(page)
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog')
  const input = palette.getByRole('textbox', { name: 'Search workspace' })
  await expect(input).toBeFocused()
  await input.pressSequentially('Feedback loops')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Feedback loops' })).toBeVisible()
  await page.keyboard.press('?')
  await expect(palette.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('a')
  await expect(palette.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(palette.getByRole('heading', { name: 'Create flashcard' })).toBeVisible()
  await expect(palette.getByLabel('Front', { exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
})

test('keyboard routes and browser history preserve the selected workspace', async ({ page }) => {
  await goToDesk(page)
  const mode = page.getByRole('navigation', { name: 'Workspace' })
  for (const [letter, label] of [
    ['m', 'Connections'],
    ['f', 'Flow'],
    ['d', 'Desk'],
  ]) {
    await page.keyboard.press('g')
    await page.keyboard.press(letter)
    await expect(mode.getByRole('button', { name: label })).toHaveAttribute('aria-current', 'page')
    await expect(page).toHaveURL(
      new RegExp('#' + (label === 'Connections' ? 'atlas' : label.toLowerCase()) + '$'),
    )
  }
  await page.goBack()
  await expect(mode.getByRole('button', { name: 'Flow' })).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await expect(mode.getByRole('button', { name: 'Connections' })).toHaveAttribute('aria-current', 'page')
  await page.goForward()
  await expect(mode.getByRole('button', { name: 'Flow' })).toHaveAttribute('aria-current', 'page')
})

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  for (const container of [page.locator('html'), page.getByRole('main'), page.locator('.app-top')]) {
    const overflow = await container.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect
      .soft(overflow, 'Unexpected horizontal scroll on ' + page.url() + ' in ' + container)
      .toBeLessThanOrEqual(1)
  }
}

for (const [width, height] of [
  [360, 760],
  [768, 1024],
  [1024, 720],
]) {
  test(`main study surfaces fit a ${width}px viewport`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await goToDesk(page)
    await checkWidth(page)
    const map = page.locator('.map-preview')
    await expect(map.getByText('Retrieval practice', { exact: true })).toBeVisible()
    const obscured = await map.evaluate(async (preview) => {
      await document.fonts.ready
      const dots = Array.from(preview.querySelectorAll('circle'), (dot) => dot.getBoundingClientRect())
      return Array.from(preview.querySelectorAll('.truncate'))
        .filter((label) => {
          const box = label.getBoundingClientRect()
          return (
            label.scrollWidth > label.clientWidth + 1 ||
            dots.some(
              (dot) =>
                dot.left < box.right &&
                dot.right > box.left &&
                dot.top < box.bottom &&
                dot.bottom > box.top,
            )
          )
        })
        .map((label) => label.textContent)
    })
    expect(obscured).toEqual([])
    async function open(name: RegExp) {
      await openWorkspace(page, name)
      await expect(page.getByRole('heading', { name }).first()).toBeVisible()
      await checkWidth(page)
    }
    await openWorkspace(page, 'Connections')
    await expect(page.getByRole('textbox', { name: 'Find in Connections' })).toBeVisible()
    await checkWidth(page)
    await openWorkspace(page, 'Studio')
    await expect(page.getByRole('heading', { name: 'Studio' })).toBeVisible()
    await checkWidth(page)
    await openWorkspace(page, 'Flow')
    await page.getByRole('button', { name: /Start session/ }).click()
    await page.getByRole('button', { name: /Hide note/ }).click()
    await expect(page.getByRole('textbox', { name: 'Your explanation' })).toBeVisible()
    await checkWidth(page)
    await open(/^Library$/)
    await open(/^Main notes$/)
    await page
      .getByRole('button', { name: /^Retrieval practice/ })
      .first()
      .click()
    await expect(page.getByRole('heading', { name: 'Retrieval practice' })).toBeVisible()
    await checkWidth(page)
    await open(/^Flashcards/)
    await page.getByRole('button', { name: /Review now/ }).click()
    await page.getByRole('button', { name: 'Show answer' }).click()
    await checkWidth(page)
    const grade = page.getByRole('button', { name: /Good/ })
    await expect(grade).toBeInViewport()
    await grade.click()
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  })
}

for (const theme of ['day', 'night', 'moonlight'])
  test(
    'critical study paths have no serious automated accessibility violations in ' + theme + ' mode',
    async ({ page }) => {
      test.setTimeout(180_000)
      if (theme !== 'day') {
        await goToDesk(page)
        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        await page
          .getByRole('button', { name: theme === 'night' ? 'Night' : 'Moonlight', exact: true })
          .click()
        await page.keyboard.press('Escape')
        await expect(page.locator('html')).toHaveAttribute('data-appearance', theme)
      }
      for (const [path, locator] of [
        ['desk', 'Desk'],
        ['tour', 'Study guide'],
        ['notes', 'All notes'],
        ['library', 'Library'],
        ['cards', 'Flashcards'],
        ['review', 'Show answer'],
        ['atlas', 'Connected main notes'],
        ['flow', 'Starting note'],
        ['studio', 'What makes a memory last?'],
        ['reader/guide-0', 'Fluency and familiarity'],
      ]) {
        await page.goto('/#' + path)
        await expect(
          page
            .getByRole('main')
            .getByText(locator, { exact: path !== 'review' })
            .first(),
        ).toBeVisible()
        if (path === 'review') {
          await page.getByRole('button', { name: 'Show answer' }).click()
          await expect(page.getByRole('button', { name: /^Good/ })).toBeVisible()
        }
        await page.evaluate(() => document.fonts.ready)
        const report = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        const serious = report.violations
          .filter((item) => item.impact === 'critical' || item.impact === 'serious')
          .map((item) => ({
            rule: item.id,
            examples: item.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
          }))
        expect.soft(serious, 'Accessibility issues on ' + path).toEqual([])
      }
    },
  )
