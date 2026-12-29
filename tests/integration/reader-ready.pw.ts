import { expect, test } from './harness'
import { pdfFixture } from '../reader/fixtures'

test('S at the first PDF span selects once the page is ready for Studio', async ({ page }) => {
  // PDF.js inserts text before its canvas and index are ready. Exercise
  // that exact moment instead of depending on a race with a fast renderer.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const span = document.querySelector('.reader-body .textLayer span')
      if (!span) return
      observer.disconnect()
      document.documentElement.dataset.earlySelect = String(
        !!document.querySelector('.reader-message[role="status"]'),
      )
      span.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', code: 'KeyS', bubbles: true, cancelable: true }),
      )
    })
    observer.observe(document, { childList: true, subtree: true })
  })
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
