import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { referencePdf } from '../reader/referencePdf'

test.describe.configure({ timeout: 90_000 })
test.use({ hasTouch: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const actions = (page: Page) => page.getByRole('group', { name: 'Passage actions' })
const selected = (page: Page) =>
  page.evaluate(() => window.getSelection()?.toString().replace(/\s+/g, ' ').trim())
const first = 'The ease of recognizing a sentence can mislead you about your ability to explain it.'
const musician = 'A musician following a score may feel secure until the score disappears.'
const next = 'Likewise, a paragraph can feel obvious while it is on the page.'

async function start(page: Page, width = 320, height = 568) {
  await page.setViewportSize({ width, height })
  await page.goto('/#reader/guide-0')
  await button(page, 'Select text').tap()
  await expect.poll(() => selected(page)).toBe('Fluency and familiarity')
  await expect(actions(page)).toBeInViewport({ ratio: 1 })
  await expect(button(page, 'Previous passage')).toBeDisabled()
  await expect(button(page, 'Next passage')).toBeEnabled()
  await expect(button(page, 'Extend selection')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.reader-notice')).toHaveCount(0)
  for (const label of [
    'Highlight',
    'Entry editor',
    'Flashcard',
    'Add comment',
    'Main note',
    'Flow',
    'Studio',
  ]) {
    const text = actions(page).getByText(label, { exact: true })
    await expect(text).toBeInViewport({ ratio: 1 })
    expect((await text.boundingBox())?.width).toBeGreaterThan(14)
  }
  expect(await page.locator('.reader-actions').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
}

test('a 320px phone can select a passage by tapping, extend it and make a cited note', async ({
  page,
}) => {
  await start(page)
  // Tap the first visible line directly, with no automated scroll to reveal it.
  const point = await area(page)
    .locator('p')
    .filter({ hasText: musician })
    .evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const x = rect.left + 36
      const y = rect.top + 18
      return { x, y, visible: el.contains(document.elementFromPoint(x, y)) }
    })
  expect(point.visible).toBe(true)
  await page.touchscreen.tap(point.x, point.y)
  await expect.poll(() => selected(page)).toBe(musician)
  await button(page, 'Extend selection').tap()
  await expect(button(page, 'Extend selection')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Next passage').tap()
  await expect.poll(() => selected(page)).toBe(musician + ' ' + next)
  await button(page, 'Previous passage').tap()
  await expect.poll(() => selected(page)).toBe(musician)
  await button(page, 'Next passage').tap()
  await page.setViewportSize({ width: 640, height: 320 })
  await expect(actions(page)).toBeInViewport({ ratio: 1 })
  await expect.poll(() => selected(page)).toBe(musician + ' ' + next)
  await page.setViewportSize({ width: 320, height: 568 })
  const entryEditor = button(page, 'Entry editor')
  await expect(entryEditor).toHaveAccessibleDescription('New reference entry')
  await entryEditor.tap()
  await expect(page.locator('.source-quote')).toContainText(musician + ' ' + next)
  await page.getByLabel('Comment', { exact: true }).fill('Fluency can be misleading')
  await button(page, 'Save reference entry').tap()
  await expect(button(page, 'Select text')).toBeVisible()
  await expect(actions(page)).toHaveCount(0)
})

test('a 360px phone can move, extend by tap, highlight and cancel with no keyboard', async ({
  page,
}) => {
  await start(page, 360, 640)
  await button(page, 'Next passage').tap()
  await expect.poll(() => selected(page)).toBe(first)
  await button(page, 'Extend selection').tap()
  await area(page)
    .locator('p')
    .filter({ hasText: musician })
    .tap({ position: { x: 35, y: 18 } })
  await expect.poll(() => selected(page)).toBe(first + ' ' + musician)
  await button(page, 'Extend selection').tap()
  await button(page, 'Next passage').tap()
  await expect.poll(() => selected(page)).toBe(next)
  await button(page, 'Highlight').tap()
  await expect(actions(page)).toContainText('Marked')
  await expect
    .poll(() =>
      page.evaluate(() => [...(CSS.highlights.get('reader-yellow') || [])].map((r) => r.toString())),
    )
    .toContain(next)
  await button(page, 'Marked, change highlight color').tap()
  await button(page, 'Highlight in red').tap()
  await expect.poll(() => page.evaluate(() => CSS.highlights.get('reader-red')?.size)).toBe(1)
  await expect(button(page, 'Flag for Inbox')).toBeInViewport({ ratio: 1 })
  await button(page, 'Previous passage').tap()
  await expect.poll(() => selected(page)).toBe(musician)
  await expect(button(page, 'Highlight')).toBeInViewport({ ratio: 1 })
  await button(page, 'Dismiss').tap()
  await expect(button(page, 'Hide highlights')).toBeVisible()
  await button(page, 'Select text').tap()
  await expect(button(page, 'Extend selection')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Dismiss').tap()
  await expect(actions(page)).toHaveCount(0)
  await expect.poll(() => selected(page)).toBe('')
  await expect(button(page, 'Select text')).toBeVisible()
})

test('touch selection can pick linked PDF lines without following the reference until dismissed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/#library')
  await button(page, 'Import book').tap()
  await page.getByLabel('Import book file').setInputFiles(referencePdf())
  await expect(button(page, 'Go to page 3 in this PDF')).toBeVisible({ timeout: 20000 })
  const diagram = area(page).getByText('Open the diagram')
  await button(page, 'Select text').tap()
  await diagram.tap()
  await expect.poll(() => selected(page)).toBe('Open the diagram')
  await expect(page.getByLabel('Jump to page')).not.toBeVisible()
  await button(page, 'Extend selection').tap()
  await button(page, 'Previous passage').tap()
  await expect.poll(() => selected(page)).toMatch(/Light and heat in a lake\s*Open the diagram/)
  await button(page, 'Dismiss').tap()
  await diagram.tap()
  await expect(page.getByLabel('Jump to page')).toHaveValue('3')
  await expect(button(page, 'Read text from scan')).toBeVisible()
})
