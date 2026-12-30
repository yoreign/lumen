import { expect, test } from './harness'

test('fixed-height menus leave room for the native selected text on desktop and phone', async ({
  page,
}) => {
  async function check(...labels: string[]) {
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 })
      for (const name of labels) {
        const menu = page.getByRole('combobox', { name, exact: true })
        await expect(menu).toBeVisible()
        // Native controls can clip their text even when scrollHeight equals clientHeight.
        // Compare to the same control sized by the browser, with its actual font and padding.
        const { assigned, natural } = await menu.evaluate(async (el) => {
          await document.fonts.ready
          const assigned = el.getBoundingClientRect().height
          const previous = el.style.height
          el.style.height = 'auto'
          const natural = el.getBoundingClientRect().height
          el.style.height = previous
          return { assigned, natural }
        })
        expect(assigned, name + ' at ' + width + 'px').toBeGreaterThanOrEqual(natural)
      }
    }
  }
  await page.goto('/#tour')
  await check('Starting main note')
  await page.goto('/#library')
  await check('Reading status', 'Sort books')
  await page.goto('/#cards')
  await page.getByRole('button', { name: 'Short review', exact: true }).click()
  await check('New flashcard limit', 'Deck')
})
