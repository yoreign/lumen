import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { pdfFixture } from '../reader/fixtures'

test.describe.configure({ timeout: 90000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString().trim())
const marks = (page: Page, name: string) =>
  page.evaluate(
    (name) => Array.from(CSS.highlights.get('reader-' + name) ?? [], (r) => r.toString()),
    name,
  )

async function openColumns(page: Page) {
  // Fixed reading order L1 R1 L2 R2. PDF.js supplies a space across the gutter
  // on each row, but no space at all when going from R1 to L2.
  const file = pdfFixture(`BT /F1 12 Tf
    20 550 Td (Alpha left) Tj 210 0 Td (Beta right) Tj
    -210 -19 Td (Gamma left) Tj 210 0 Td (Delta right) Tj
    -210 -42 Td (An ordinary line ends in photo) Tj 0 -17 Td (synthesis) Tj ET`)
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(button(page, 'Select text')).toBeEnabled({ timeout: 20000 })
  await button(page, 'Next page').click()
  await button(page, 'Next page').click()
  await expect(page.locator('.textLayer')).toContainText('Alpha left')
  await expect(button(page, 'Select text')).toBeEnabled()
}

test('S separates aligned PDF columns and keeps the right-hand highlight at its original offsets after zoom', async ({
  page,
}) => {
  await openColumns(page)
  const layer = page.locator('.textLayer')
  expect(await layer.textContent()).toContain('Alpha left Beta rightGamma left Delta right')
  await page.keyboard.press('s')
  await expect.poll(() => selected(page)).toBe('Alpha left')
  for (const line of ['Beta right', 'Gamma left', 'Delta right']) {
    await page.keyboard.press('ArrowDown')
    await expect.poll(() => selected(page)).toBe(line)
  }
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => selected(page)).toBe('Beta right')
  await page.keyboard.press('Shift+h')
  await expect.poll(() => marks(page, 'yellow')).toEqual(['Beta right'])
  await page.keyboard.press('a')
  await button(page, 'Zoom in').click()
  await expect(page.getByText('110%')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => marks(page, 'yellow')).toEqual(['Beta right'])
  await page.reload()
  await expect.poll(() => marks(page, 'yellow')).toEqual(['Beta right'])
})

test.describe('column selection on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 640 } })
  test('tapping one side of an aligned row cites just that side', async ({ page }) => {
    await openColumns(page)
    await button(page, 'Select text').tap()
    await page.locator('.textLayer').getByText('Delta right').tap()
    await expect.poll(() => selected(page)).toBe('Delta right')
    await button(page, 'Previous passage').tap()
    await expect.poll(() => selected(page)).toBe('Gamma left')
    await button(page, 'Entry editor').tap()
    await expect(page.locator('.source-quote')).toContainText('Gamma left')
    await expect(page.locator('.source-quote')).not.toContainText(/Beta|Delta/)
  })
})

test('Find and workspace search avoid both directions of a PDF gutter but still find wrapped words', async ({
  page,
}) => {
  await openColumns(page)
  await page.keyboard.press('f')
  const find = page.getByRole('searchbox', { name: 'Find in book' })
  for (const [word, falsePhrase] of [
    ['Beta right', 'Alpha left Beta right'],
    ['Gamma left', 'Beta right Gamma left'],
  ]) {
    await find.fill(word)
    await expect(page.locator('.reader-find-status')).toContainText('1 match')
    await expect.poll(() => marks(page, 'search')).toEqual([word])
    await find.fill(falsePhrase)
    await expect(page.locator('.reader-find-status')).toContainText('No matches found.')
    await expect.poll(() => marks(page, 'search')).toEqual([])
  }
  // Deliver Enter immediately after the pasted text, before a paint. On
  // slow frames the last search's "No matches" count used to consume it.
  await find.evaluate(async (input: HTMLInputElement) => {
    const value = 'photosynthesis'
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(
      new InputEvent('input', { bubbles: true, data: value, inputType: 'insertFromPaste' }),
    )
    await Promise.resolve()
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' }))
  })
  await expect.poll(() => marks(page, 'target')).toEqual(['photosynthesis'])
  await find.press('Escape')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('Beta right Gamma left')
  await search.press('Control+Enter')
  await expect(page.getByText(/No matching passages/)).toBeVisible()
  await search.fill('Gamma left')
  await search.press('Control+Enter')
  await expect(page.getByText('1 matching page', { exact: true })).toBeVisible()
  const hit = page.getByRole('button', { name: /Recall reader.*Gamma left/ })
  await expect(hit).not.toContainText(/Alpha|Beta|Delta/)
  await hit.click()
  await expect.poll(() => marks(page, 'target')).toEqual(['Gamma left'])
})
