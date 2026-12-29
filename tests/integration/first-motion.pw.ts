import { expect, test } from './harness'

test('Library has its J handler at the instant the first book becomes visible', async ({ page }) => {
  // Fire synchronously from the first DOM commit, before a possible passive
  // effect. This targets the original dropped input without using a sleep.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const first = document.getElementById('book-guide-0')
      if (!first?.getClientRects().length) return
      observer.disconnect()
      const down = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true })
      document.body.dispatchEvent(down)
      document.documentElement.dataset.firstMotion =
        document.activeElement === first ? 'handled' : 'missed'
    })
    observer.observe(document, { childList: true, subtree: true })
  })
  await page.goto('/#library')
  await expect(page.locator('html')).toHaveAttribute('data-first-motion', /handled|missed/)
  expect(await page.locator('html').getAttribute('data-first-motion')).toBe('handled')
  await expect(page.locator('#book-guide-0')).toBeFocused()
  await page.keyboard.press('j')
  await expect(page.locator('#book-guide-1')).toBeFocused()
  await page.keyboard.press('k')
  await expect(page.locator('#book-guide-0')).toBeFocused()
})
