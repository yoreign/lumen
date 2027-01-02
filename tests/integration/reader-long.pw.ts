import type { Page } from '@playwright/test'
import { dailyTitle, longEpub } from '../reader/longBook'
import { expect, test } from './harness'

test.describe.configure({ timeout: 90_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const position = (page: Page) =>
  area(page).evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight))
const ready = (page: Page) => expect(button(page, 'Select text')).toBeEnabled({ timeout: 15_000 })

async function load(page: Page, ncx = false) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(longEpub(ncx))
  await ready(page)
}

async function scroll(page: Page, fraction: number) {
  await area(page).evaluate(
    (el, f) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * f),
    fraction,
  )
  // The first of two sections accounts for half the book's progress.
  await expect
    .poll(() => page.locator('.reader-progress i').evaluate((el) => parseFloat(el.style.width) / 50))
    .toBeCloseTo(fraction, 2)
}

async function notebook(page: Page) {
  await button(page, 'Margin').click()
  await button(page, 'Open reference note').click()
  await expect(page.getByRole('region', { name: 'Reference note' })).toBeVisible()
}

test('an unquoted note and a bookmark reopen within a long section without overriding later reading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 745 })
  await load(page)
  await scroll(page, 0.72)
  await page.keyboard.press('n')
  await page.getByRole('dialog').getByLabel('Topics', { exact: true }).fill('#calibration')
  await page.getByLabel('Comment', { exact: true }).fill('Compare this observation with early winter.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Reference entry saved', { exact: true })).toBeVisible()
  await scroll(page, 0.25)
  await notebook(page)
  const row = page.getByRole('region', { name: 'Reference note' }).getByRole('listitem')
  await expect(row).toContainText('Section 1')
  await expect(row).toContainText('Compare this observation with early winter.')
  await expect(row).toContainText('#calibration')
  await row.getByRole('button', { name: 'Open source', exact: true }).click()
  await expect.poll(() => position(page)).toBeCloseTo(0.72, 2)
  await scroll(page, 0.87)
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.87, 2)
  await scroll(page, 0.6)
  await page.keyboard.press('b')
  await expect(button(page, 'Remove bookmark')).toBeVisible()
  await scroll(page, 0.1)
  await notebook(page)
  await button(page, 'Bookmarks 1').click()
  await page
    .getByRole('region', { name: 'Reference note' })
    .getByRole('listitem')
    .getByRole('button')
    .click()
  await expect.poll(() => position(page)).toBeCloseTo(0.6, 2)
  await scroll(page, 0.82)
  await page.reload()
  await ready(page)
  await expect.poll(() => position(page)).toBeCloseTo(0.82, 2)
})

test('the margin keeps the first writing position and an unquoted card has its own position', async ({
  page,
}) => {
  await load(page)
  await scroll(page, 0.39)
  await page.keyboard.press('m')
  const form = page.getByRole('form', { name: 'Margin comment' })
  const input = form.getByRole('textbox', { name: 'Margin comment', exact: true })
  await input.fill('The winter and summer readings differ.')
  await input.press('Escape')
  await scroll(page, 0.68)
  await form.getByRole('button', { name: 'Section 1' }).click()
  await expect.poll(() => position(page)).toBeCloseTo(0.39, 2)
  await input.press('Control+Enter')
  await expect(page.locator('.reader-linked')).toHaveCount(1)
  await button(page, 'Close panel').click()
  await scroll(page, 0.58)
  await page.keyboard.press('c')
  await page.getByLabel('Front', { exact: true }).fill('What is measured here?')
  await page.getByLabel('Back', { exact: true }).fill('Incoming sunlight.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  await scroll(page, 0.12)
  await notebook(page)
  await button(page, 'Flashcards 1').click()
  await page
    .getByRole('region', { name: 'Reference note' })
    .getByRole('button', { name: 'Section 1', exact: true })
    .click()
  await expect.poll(() => position(page)).toBeCloseTo(0.58, 2)
})

test('scrolling away releases a keyboard passage and S starts near the current line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 745 })
  await load(page)
  await page.keyboard.press('s')
  const actions = page.getByRole('group', { name: 'Passage actions' })
  await expect(actions).toBeVisible()
  await scroll(page, 0.74)
  await expect(actions).toHaveCount(0)
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.source-quote')).toContainText(dailyTitle)
  await expect(dialog.locator('.source-quote')).not.toContainText('Getting started')
  await button(page, 'Cancel').click()

  const paragraph = area(page).locator('[data-anchor-id=deep]')
  await paragraph.evaluate((el) => {
    const view = el.closest('.reader-scroll')!
    view.scrollTop +=
      el.getBoundingClientRect().top - view.getBoundingClientRect().top + el.clientHeight * 0.7
  })
  const prior = await position(page)
  await page.keyboard.press('s')
  await expect(actions).toBeVisible()
  const selected = () => page.evaluate(() => window.getSelection()?.toString() || '')
  const first = await selected()
  expect(first).toMatch(
    /^Observation 3\d describes how incoming sunlight changed during a cold morning\.$/,
  )
  expect(Math.abs(prior - (await position(page)))).toBeLessThan(0.025)
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(selected).toMatch(/^Observation 3\d.*Observation 3\d.*morning\.$/)
  const extended = await selected()
  await page.keyboard.press('Shift+h')
  await expect(page.getByText(/Saved to this book’s reference note/)).toBeVisible()
  await notebook(page)
  await page
    .getByRole('region', { name: 'Reference note' })
    .getByRole('listitem')
    .filter({ hasText: extended })
    .getByRole('button', { name: 'Section 1' })
    .click()
  await expect
    .poll(() =>
      page.evaluate(() => [...(CSS.highlights.get('reader-target') || [])].map((r) => r.toString())),
    )
    .toEqual([extended])
})

test('mobile search reaches every match and resumes from the last jump after the drawer closes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 745 })
  await load(page)
  const query = page.getByRole('searchbox', { name: 'Find in book' })
  const target = (station: number) =>
    expect
      .poll(() =>
        page.evaluate(() => {
          const [hit] = CSS.highlights.get('reader-target') || []
          return hit?.startContainer.parentElement?.textContent?.split('.')[0]
        }),
      )
      .toBe('Station ' + station)
  await page.keyboard.press('f')
  await query.fill('Station')
  await expect(page.getByText('160 matches', { exact: true })).toBeVisible()
  await expect(page.locator('.reader-find >button')).toHaveCount(24)
  await query.press('Shift+Enter')
  await target(160)
  await expect(page.getByLabel('Jump to section')).toHaveValue('2')
  await page.keyboard.press('f')
  await expect(page.getByText('160 of 160 matches', { exact: true })).toBeVisible()
  await query.press('Enter')
  await target(1)
  await page.keyboard.press('f')
  await query.press('Enter')
  await target(2)
  await page.keyboard.press('f')
  await query.press('PageDown')
  await expect(page.getByText('25–48 of 160', { exact: true })).toBeVisible()
  await query.press('PageUp')
  await expect(page.getByText('1–24 of 160', { exact: true })).toBeVisible()
  for (let i = 0; i < 4; i++) await button(page, 'Later matches').click()
  await expect(page.getByText('97–120 of 160', { exact: true })).toBeVisible()
  await page.locator('.reader-find>button').nth(4).click()
  await target(101)
  await page.keyboard.press('f')
  await expect(page.getByText('101 of 160 matches', { exact: true })).toBeVisible()
  await query.fill('observation 39')
  await expect(page.getByText('1 match', { exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Search result pages' })).toHaveCount(0)
  // Do not lose Enter when it arrives before the debounce completes.
  await query.fill('Station 154.')
  await query.press('Enter')
  await target(154)
})

for (const ncx of [false, true]) {
  test(
    (ncx ? 'NCX' : 'EPUB 3') + ' contents preserve multiple headings in a single section',
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 780 })
      await load(page, ncx)
      await button(page, 'Contents').click()
      const chapters = page.locator('.reader-chapters>button')
      await expect(chapters).toHaveCount(5)
      await chapters.filter({ hasText: 'A worked model' }).click()
      await expect(area(page).getByRole('heading', { name: 'A worked model' })).toBeInViewport()
      await button(page, 'Contents').click()
      await expect(chapters.filter({ hasText: 'A worked model' })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await chapters.filter({ hasText: 'Cycles' }).click()
      await expect(area(page).getByRole('heading', { name: 'Cycles' })).toBeInViewport()
    },
  )
}
