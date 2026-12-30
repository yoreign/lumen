import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { fixtureArchive } from '../backup-fixture'
import { blank, seed } from '../../src/seed'
import type { Library } from '../../src/types'
import type { Grade, ReviewLog } from '../../src/recall/types'
import { expect, test } from './harness'
import { downloadBackup } from './download'

test.use({ locale: 'en-US', timezoneId: 'UTC' })

const hour = 3_600_000
const day = 24 * hour
const now = Date.UTC(2026, 9, 15, 23, 40)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const chart = (page: Page) => page.getByRole('region', { name: 'Recall by delay' })
const bars = (page: Page) => chart(page).getByRole('listitem')
const search = (page: Page) => page.getByRole('textbox', { name: 'Search flashcards' })
const questions = (page: Page) => page.locator('.lc-prompt')

async function restore(page: Page, data: Library, files: Record<string, Blob> = {}) {
  const archive = await fixtureArchive(data, files)
  await page.goto('/')
  await button(page, 'Settings').click()
  await page.getByLabel('Backup file').setInputFiles({
    name: 'review-history.lumen',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(await archive.arrayBuffer()),
  })
  await expect(page.getByRole('heading', { name: 'Restore backup?' })).toBeVisible()
  await button(page, 'Restore backup').click()
  await expect(page.getByText('Backup loaded', { exact: true })).toBeVisible()
  await page.keyboard.press('g')
  await page.keyboard.press('c')
  await expect(page.getByRole('heading', { name: 'Flashcards', exact: true })).toBeVisible()
}

test('a short retry, practice, delayed miss and undo leave separate evidence, with a route back to the source', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.clock.install({ time: new Date(now) })
  await page.goto('/#cards')
  const insights = button(page, 'Insights')
  await insights.click()
  await expect(bars(page)).toHaveCount(2)
  await expect(chart(page).getByText('No repeats yet')).toHaveCount(2)
  const review = async (practice = false) => {
    await search(page).fill('three practice attempts')
    await button(page, practice ? 'Practice' : 'Review now 1').click()
    const session = page.getByRole('region', { name: practice ? 'Practice' : 'Review', exact: true })
    await expect(session.getByRole('heading')).toContainText('three practice attempts')
    await page.keyboard.press('Space')
    await page.keyboard.press(practice ? '4' : '1')
    await expect(button(page, 'Done')).toBeVisible()
  }
  async function finish() {
    await button(page, 'Done').click()
    await insights.click()
    await expect(chart(page)).toBeVisible()
  }

  await review()
  await finish()
  await expect(chart(page).getByText('No repeats yet')).toHaveCount(2)
  await page.clock.fastForward(61_000)
  await review()
  await finish()
  await expect(bars(page).last()).toContainText('0 of 1 recalled')
  await expect(chart(page).getByRole('button', { name: /missed flashcard/ })).toHaveCount(0)

  await page.clock.fastForward(23 * hour)
  await review(true)
  await finish()
  await expect(bars(page).last()).toContainText('0 of 1 recalled')
  await page.clock.fastForward(hour + 60_000)
  await review()
  await page.keyboard.press('z')
  await expect(page.getByRole('region', { name: 'Review', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await insights.click()
  await expect(bars(page).first()).toContainText('No repeats yet')
  await review()
  await finish()
  await expect(bars(page).first()).toContainText('0 of 1 recalled')
  await expect(bars(page).last()).toContainText('0 of 1 recalled')
  await button(page, 'Settings').click()
  const before = (await downloadBackup(page)).data
  expect(before.logs.map((l) => l.grade)).toEqual([1, 1, 1])
  await page.keyboard.press('Escape')
  await page.keyboard.press('j')
  await expect(button(page, 'See 1 missed flashcard · 24h+')).toBeFocused()
  await page.keyboard.press('j')
  await expect(button(page, 'See today’s misses')).toBeFocused()
  await page.keyboard.press('k')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Filter by status')).toHaveValue('Delayed misses')
  const row = questions(page)
  await expect(row).toBeFocused()
  await expect(row).toContainText('Again after 24h')
  await page.keyboard.press('Enter')
  await button(page, 'The spacing effect').click()
  await expect(page.getByRole('heading', { name: 'The spacing effect', exact: true })).toBeVisible()
  await page.goBack()
  await expect(row).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('button', { name: /The Art of Memory/ }).click()
  await expect(page).toHaveURL(/#reader/)
  await page.goBack()
  await expect(row).toBeFocused()
  await button(page, 'Edit').click()
  await page.getByLabel('Front', { exact: true }).fill('How can I spread out three sessions?')
  await page.keyboard.press('Control+Enter')
  await expect(row).toContainText('spread out three sessions')
  await button(page, 'Settings').click()
  const after = (await downloadBackup(page)).data
  const card = (library: Library) => library.cards.find((c) => c.id === before.logs[0].cardId)!
  expect(after.logs).toEqual(before.logs)
  expect(card(after).schedule).toEqual(card(before).schedule)
  expect(card(after).due).toEqual(card(before).due)
})

function log(cardId: string, at: number, grade: Grade): ReviewLog {
  return { id: [cardId, at, grade].join('-'), cardId, at, grade, deck: 'Before moving', elapsed: 900 }
}

test('restored unsorted history keeps past misses and filters current questions by recency and deck', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(now) })
  const { data, files } = seed()
  const [a, b, c, d, e, f] = [0, 1, 5, 9, 6, 8].map((index) => data.cards[index].id)
  const start = Date.UTC(2026, 8, 16)
  data.cards[5].suspended = true
  data.cards[6].buriedUntil = now + day
  data.logs = [
    log(a, now + 10 * 60_000, 1),
    log(a, now - day, 1),
    log(a, now - 26 * day, 1),
    log(a, now - 45 * day, 3),
    log(a, now - day + 60_000, 3),
    log(b, now - 2 * day, 1),
    log(b, now - 2 * day + 60_000, 1),
    log(c, now - 58 * day, 3),
    log(c, start, 1),
    log(d, now - 2 * day, 3),
    log(d, now - day, 2),
    log(d, now - day, 1),
    log('deleted', now - 3 * day, 2),
    log('deleted', now, 1),
    log(e, now - 9 * day, 2),
    log(e, now - 5 * day, 1),
    log(f, now - 3 * day, 3),
    log(f, now - 2 * day, 4),
  ]
  await restore(page, data, files)
  await button(page, 'Insights').click()
  const delayed = bars(page).first()
  await expect(chart(page)).toContainText('6 flashcards came back')
  await expect(delayed).toContainText('2 of 7 recalled')
  await expect(delayed).toContainText('5 Again')
  await expect(bars(page).last()).toContainText('1 of 3 recalled')
  await expect(page.getByText('1 attempt across 1 distinct flashcard.')).toBeVisible()
  await expect(button(page, 'See today’s misses')).toHaveCount(0)
  await button(page, 'See 3 missed flashcards · 24h+').click()
  await expect(questions(page)).toHaveCount(3)
  await expect(questions(page).nth(0)).toContainText('2 delayed misses')
  await expect(questions(page).nth(1)).toContainText('Buried')
  await expect(questions(page).nth(2)).toContainText('Suspended')
  await page.getByLabel('Filter by deck').selectOption('Systems')
  await expect(questions(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Review now|Practice/ })).toHaveCount(0)
  await search(page).fill('melting ice')
  await expect(questions(page)).toHaveCount(1)
  await questions(page).click()
  await expect(button(page, 'Edit')).toBeVisible()
  await button(page, 'Insights').click()
  await page.clock.fastForward(11 * 60_000)
  await expect(delayed).toContainText('2 of 8 recalled')
  await expect(page.getByText('2 attempts across 2 distinct flashcards.')).toBeVisible()
  await page.clock.fastForward(10 * 60_000)
  await expect(delayed).toContainText('2 of 7 recalled')
  await expect(button(page, 'See 2 missed flashcards · 24h+')).toBeVisible()
  await expect(page.locator('.lc-today')).toContainText('Your first scheduled review')
  await page.setViewportSize({ width: 320, height: 680 })
  await button(page, 'See 2 missed flashcards · 24h+').click()
  await expect(questions(page)).toHaveCount(2)
  expect(await page.getByLabel('Filter by status').evaluate((el) => el.clientWidth)).toBeGreaterThan(220)
  expect(
    await questions(page).evaluateAll((rows) => rows.every((n) => n.scrollWidth <= n.clientWidth + 1)),
  ).toBe(true)
})

test('a phone can inspect historical results after every card is removed, in either theme', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.clock.setFixedTime(new Date(now))
  const data = blank()
  data.logs = [
    log('removed', now - 5 * day, 3),
    log('removed', now - 3 * day, 1),
    ...Array.from({ length: 1_250 }, (_, i) => log('removed', now - 1_250 + i, i % 5 === 0 ? 1 : 3)),
  ]
  await restore(page, data)
  await expect(chart(page)).toContainText('These missed flashcards are no longer in the library.')
  await expect(chart(page).getByRole('button', { name: /missed flashcard/ })).toHaveCount(0)
  await expect(bars(page).first()).toContainText('0 of 2 recalled')
  await expect(bars(page).last()).toContainText('1,000 of 1,249 recalled')
  await expect(page.getByRole('heading', { name: 'Start a deck' })).toBeVisible()
  await chart(page).getByText('How to read this').click()
  await expect(chart(page).getByText(/First grades have no gap/)).toBeVisible()
  await page.setViewportSize({ width: 320, height: 680 })
  for (const theme of ['Day', 'Night']) {
    if (theme === 'Night') {
      await button(page, 'Toggle sidebar').click()
      await button(page, 'Settings').click()
      await button(page, 'Night').click()
      await page.keyboard.press('Escape')
      await expect(page.locator('html')).toHaveAttribute('data-appearance', 'night')
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    // Measure after the button color transition has finished.
    await page.locator('.lc-insights').evaluate(async (root) => {
      await document.fonts.ready
      await Promise.allSettled(root.getAnimations({ subtree: true }).map((a) => a.finished))
    })
    expect(
      await page
        .locator('main,.lc-browser,.lc-insights,.panel,.lc-gap-chart,.lc-week')
        .evaluateAll((nodes) =>
          nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
        ),
      theme,
    ).toEqual([])
    const report = await new AxeBuilder({ page })
      .include('.lc-insights')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      report.violations
        .filter((v) => v.impact === 'critical' || v.impact === 'serious')
        .map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
      theme,
    ).toEqual([])
  }
})
