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

test('Extract accepts X at the first visible note, before its next paint', async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const button = document.querySelector('.extract-action')
      if (!button?.getClientRects().length) return
      observer.disconnect()
      const key = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true })
      document.body.dispatchEvent(key)
      document.documentElement.dataset.firstMotion = key.defaultPrevented ? 'handled' : 'missed'
    })
    observer.observe(document, { subtree: true, childList: true })
  })
  await page.goto('/#notes/idea-0')
  await expect(page.locator('html')).toHaveAttribute('data-first-motion', /handled|missed/)
  expect(await page.locator('html').getAttribute('data-first-motion')).toBe('handled')
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Extract an idea' })).toBeVisible()
  await expect(page.locator('.passage-options > button').first()).toBeFocused()
})

test('a history event on the first Connections frame reaches Library', async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.title !== 'Connections · Lumen') return
      observer.disconnect()
      // Deliver the same pair as a completed same-document history traversal
      // at the first observable frame, before passive effects can run.
      history.pushState(null, '', '#library')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    observer.observe(document, { childList: true, subtree: true })
  })
  await page.goto('/#atlas')
  await expect(page).toHaveURL(/#library$/)
  await expect(page).toHaveTitle('Library · Lumen')
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveTitle('Connections · Lumen')
})
