import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { epubFixture, pdfFixture } from '../reader/fixtures'

test.describe.configure({ timeout: 60_000 })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const linked = (page: Page) => page.getByRole('region', { name: 'Linked notes', exact: true })
const actions = (page: Page) => page.getByRole('group', { name: 'Passage actions' })

async function load(page: Page, file: ReturnType<typeof epubFixture>) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(button(page, 'Select text')).toBeVisible({ timeout: 15000 })
}

async function save(page: Page, comment: string) {
  await page.keyboard.press('n')
  const input = page.getByLabel('Comment', { exact: true })
  await expect(input).toBeFocused()
  await input.fill(comment)
  await page.keyboard.press('Control+Enter')
  await expect(input).toHaveCount(0)
}

function marks(page: Page, kind = 'note') {
  return page.evaluate(
    (type) => [...(CSS.highlights.get('reader-' + type) || [])].map((range) => range.toString()),
    kind,
  )
}

function point(page: Page) {
  return page.evaluate(() => {
    const range = [...CSS.highlights.get('reader-note')!][0] as Range
    const rect = range.getClientRects()[0]
    return { x: rect.left + Math.min(22, rect.width / 2), y: rect.top + rect.height / 2 }
  })
}

test('a PDF note stays linked after reload, zoom and a citation jump without changing native text', async ({
  page,
}) => {
  await load(page, pdfFixture())
  const quote = 'First page with selectable text.'
  const comment = 'Visual evidence'
  const spans = area(page).locator('.textLayer span')
  const content = await spans.allTextContents()
  await page.keyboard.press('s')
  await save(page, comment)
  await expect.poll(() => marks(page)).toEqual([quote])
  expect(await marks(page, 'yellow')).toEqual([])
  expect(await spans.allTextContents()).toEqual(content)
  await page.reload()
  await expect.poll(() => marks(page)).toEqual([quote])
  await page.keyboard.press('a')
  await button(page, 'Sepia').click()
  await button(page, 'Zoom in').click()
  await button(page, 'Close preferences').click()
  await expect.poll(() => marks(page)).toEqual([quote])
  const { x, y } = await point(page)
  await page.mouse.click(x, y)
  await expect(actions(page)).toHaveCount(0)
  await linked(page).getByRole('button', { name: quote, exact: true }).click()
  await expect(page.getByRole('article')).toContainText(comment)
  await expect(page.locator('.source-quote')).toContainText(quote)
  await page.locator('.source-quote button').click()
  await expect.poll(() => marks(page, 'target')).toEqual([quote])
  expect(await marks(page)).toEqual([quote])
  await expect(area(page).locator('mark,button')).toHaveCount(0)
  await page.keyboard.press('s')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(actions(page)).toBeVisible()
  const selected = await page.evaluate(() => getSelection()?.toString())
  expect(selected).toMatch(/First page with selectable text\.\s*Letters become landmarks\./)
  await expect(linked(page)).toHaveCount(0)
})

test('shared note links coexist with highlight actions, hide for recall and respect a saved opt-out', async ({
  page,
}) => {
  await load(page, epubFixture())
  const quote = 'The clearing'
  await page.keyboard.press('s')
  await page.keyboard.press('m')
  await page.getByRole('textbox', { name: 'Margin comment', exact: true }).fill('An opening')
  await page.keyboard.press('Control+Enter')
  await expect.poll(() => marks(page)).toEqual([quote])
  await button(page, 'Close panel').click()
  await page.keyboard.press('s')
  await page.keyboard.press('x')
  await page.getByLabel('Note title').fill('A forest')
  await page.getByLabel('Note', { exact: true }).fill('Trees frame the view.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByLabel('Note title')).toHaveCount(0)
  await page.keyboard.press('s')
  await page.keyboard.press('Shift+h')
  await expect.poll(() => marks(page, 'yellow')).toEqual([quote])
  const { x, y } = await point(page)
  await page.mouse.click(x, y)
  await expect(linked(page)).toContainText(quote)
  await expect(linked(page)).toContainText('A forest')
  await expect(actions(page).getByRole('button', { name: 'Create flashcard' })).toBeVisible()
  await page.keyboard.press('r')
  await expect.poll(() => marks(page, 'mask')).toEqual([quote])
  expect(await marks(page)).toEqual([])
  await page.keyboard.press('Shift+n')
  await expect(linked(page)).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect.poll(() => marks(page)).toEqual([quote])

  await button(page, 'Reading preferences').click()
  const toggle = page.getByRole('switch', { name: 'Underline linked notes' })
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await page.reload()
  await expect.poll(() => marks(page, 'yellow')).toEqual([quote])
  expect(await marks(page)).toEqual([])
  await page.keyboard.press('Shift+n')
  const list = linked(page).locator('button[data-note]')
  await expect(list).toHaveCount(2)
  await expect(list.first()).toBeFocused()
  await page.keyboard.press('j')
  await expect(list.last()).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(list.first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(area(page)).toBeFocused()
  await expect(linked(page)).toHaveCount(0)
  await page.keyboard.press('Shift+n')
  await page.keyboard.press('Enter')
  await expect(page.locator('.source-quote')).toContainText(quote)
})

test.describe('mobile focus reader', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 680 } })
  test('a tap opens only the cited occurrence of a repeated EPUB paragraph', async ({ page }) => {
    await load(page, epubFixture())
    await button(page, 'Reading preferences').click()
    await button(page, 'Night').click()
    await button(page, 'Close preferences').click()
    await page.keyboard.press('z')
    await button(page, 'Next section').click()
    const paragraphs = area(page).locator('p')
    const occurrence = (name: string) =>
      paragraphs.evaluateAll((nodes, name) => {
        const [range] = CSS.highlights.get('reader-' + name) ?? []
        return range ? nodes.findIndex((p) => p.contains(range.startContainer)) : -1
      }, name)
    const quote = 'Follow the movement of a single cloud above the horizon.'
    await expect(paragraphs).toHaveCount(66)
    await page.keyboard.press('s')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await save(page, 'Movement and time')
    await expect.poll(() => marks(page)).toEqual([quote])
    expect(await occurrence('note')).toBe(1)
    await paragraphs.first().tap({ position: { x: 20, y: 16 } })
    await expect(linked(page)).toHaveCount(0)
    const { x, y } = await point(page)
    await page.touchscreen.tap(x, y)
    const entry = linked(page).getByRole('button', { name: quote, exact: true })
    await expect(entry).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Close linked notes')).toBeInViewport({ ratio: 1 })
    await entry.tap()
    await expect(page.getByRole('article')).toContainText('Movement and time')
    await expect(page.locator('.source-quote')).toContainText(quote)
    await page.locator('.source-quote button').tap()
    await expect.poll(() => marks(page, 'target')).toEqual([quote])
    expect(await occurrence('target')).toBe(1)
    await button(page, 'Previous section').tap()
    await expect(area(page).getByText('The clearing')).toBeVisible()
    expect(await marks(page)).toEqual([])
    await page.keyboard.press('Shift+n')
    await expect(linked(page)).toHaveCount(0)
  })
})

test('page notes remain accessible with keyboard and Notebook without custom highlight support', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'Highlight', { value: undefined }))
  await load(page, epubFixture())
  await save(page, 'The whole section')
  await page.keyboard.press('s')
  await save(page, 'A quoted passage')
  await page.keyboard.press('Shift+n')
  await expect(linked(page)).toContainText('The clearing')
  await expect(linked(page)).toContainText('Field Notes · Section 1')
  await page.keyboard.press('Escape')
  await button(page, 'Margin').click()
  await expect(page.locator('.reader-linked')).toHaveCount(2)
  await expect(page.locator('.reader-linked').filter({ hasText: 'The whole section' })).toHaveCount(1)
  await page.locator('.reader-linked').filter({ hasText: 'A quoted passage' }).click()
  await expect(page.locator('.source-quote')).toContainText('The clearing')
})
