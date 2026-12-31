import { expect, test } from './harness'
import { pdfFixture } from '../reader/fixtures'
import type { Page } from '@playwright/test'

// Issue the command at text insertion, before the page index is ready.
// A slow chart can leave a PDF in this state for seconds after text appears.
async function atFirstText(page: Page, action: 'select' | 'note' | 'study' | 'pending') {
  await page.addInitScript((action) => {
    const observer = new MutationObserver(() => {
      const pdf = action === 'note' || action === 'select'
      const target = document.querySelector(pdf ? '.reader-body .textLayer span' : '.reader-body p')
      if (!target) return
      observer.disconnect()
      document.documentElement.dataset.earlySelect = String(
        !!document.querySelector('.reader-message[role="status"]'),
      )
      const press = (key: string, shiftKey = false) =>
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
        )
      if (action === 'select' || action === 'pending') {
        press('s')
        press('Shift', true)
        if (action === 'pending') press('F', true)
        return
      }
      const range = document.createRange()
      if (pdf) {
        const text = target.firstChild!
        const offset = text.textContent!.indexOf('selectable')
        range.setStart(text, offset)
        range.setEnd(text, offset + 'selectable'.length)
      } else range.selectNodeContents(target)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      if (action === 'note') press('n')
      else press('F', true)
    })
    observer.observe(document, { childList: true, subtree: true })
  }, action)
}

test('S at the first PDF span selects once the page is ready for Studio', async ({ page }) => {
  await atFirstText(page, 'select')
  await page.goto('/#library')
  await page.getByRole('button', { name: 'Import book', exact: true }).click()
  await page.getByLabel('Import book file').setInputFiles(pdfFixture())
  const area = page.getByRole('region', { name: 'Reading area' })
  const quote = 'First page with selectable text.'
  await expect(area.getByText(quote)).toBeVisible({ timeout: 20000 })
  await expect(page.locator('html')).toHaveAttribute('data-early-select', 'true')
  await expect(page.getByRole('button', { name: 'Add to Studio', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(quote)
  await page.keyboard.press('p')
  await expect(page.getByRole('dialog')).toContainText(quote)
})

test('N preserves native PDF selection offsets before paint and leaves them behind on a page turn', async ({
  page,
}) => {
  await atFirstText(page, 'note')
  await page.goto('/#library')
  await page.getByRole('button', { name: 'Import book', exact: true }).click()
  await page.getByLabel('Import book file').setInputFiles(pdfFixture())
  await expect(page.locator('html')).toHaveAttribute('data-early-select', 'true', { timeout: 20000 })
  await expect(page.locator('.source-quote p')).toHaveText('selectable')
  await page.getByLabel('Comment', { exact: true }).fill('Selecting words in a chart')
  await page.keyboard.press('Control+Enter')
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(CSS.highlights.get('reader-note') ?? [], (range) => range.toString()),
      ),
    )
    .toEqual(['selectable'])
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('n')
  await expect(page.locator('.source-quote button')).toHaveText('Recall reader · Page 2')
})

test('Shift+F uses a native EPUB range even before selectionchange', async ({ page }) => {
  await atFirstText(page, 'study')
  await page.goto('/#reader/guide-0')
  await expect(page.locator('html')).toHaveAttribute('data-early-select', 'true')
  await expect(page.getByRole('button', { name: /Hide passage/ })).toBeVisible()
  await expect(page.locator('.flow-excerpt')).toContainText('The ease of recognizing a sentence')
})

test('a premature Shift+F keeps S pending without opening Find or choosing unseen text', async ({
  page,
}) => {
  await atFirstText(page, 'pending')
  await page.goto('/#reader/guide-0')
  await expect(page.locator('html')).toHaveAttribute('data-early-select', 'true')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Find in book' })).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+f')
  await expect(page.locator('.flow-excerpt')).toContainText('The ease of recognizing a sentence')
})
