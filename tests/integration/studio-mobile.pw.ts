import type { Locator, Page } from '@playwright/test'
import { expect, test } from './harness'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.getByRole('textbox', { name: 'Your synthesis' })

async function clearOfTools(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 0.99 })
  await expect
    .poll(() =>
      target.evaluate((el) => {
        const tools = document.querySelector('.studio-tools')!.getBoundingClientRect()
        return el.getBoundingClientRect().top - tools.bottom
      }),
    )
    .toBeGreaterThanOrEqual(-1)
}

test.describe('writing below the evidence', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a reader can revise and return to the same evidence without hiding the sources', async ({
    page,
  }) => {
    await page.goto('/#studio')
    const card = page.locator('.studio-item').filter({ hasText: 'The cost of switching' })
    await card.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await clearOfTools(card)
    const y = (await card.boundingBox())!.y
    await expect(button(page, 'Write')).toBeInViewport({ ratio: 1 })
    await button(page, 'Write').tap()
    const writer = editor(page)
    await expect(writer).toBeFocused()
    await clearOfTools(page.getByRole('region', { name: 'Synthesis' }))
    const draft = 'My first account, with the sources in view.'
    await writer.fill(draft)
    await button(page, 'Back to sources and ideas').tap()
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(2)
    await expect(button(page, 'Resume draft')).toBeInViewport({ ratio: 1 })
    await button(page, 'Hide sources').tap()
    await expect(writer).toBeFocused()
    await expect(writer).toHaveValue('')
    await expect(button(page, 'Back to sources and ideas')).toHaveCount(0)
    await expect(button(page, 'Resume draft')).toHaveCount(0)
    const attempt = 'My attempt without the sources.'
    await writer.fill(attempt)
    await button(page, 'Check against sources').tap()
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(2)
    await button(page, 'Resume draft').tap()
    await expect(writer).toBeFocused()
    await expect(writer).toHaveValue(draft)
    await clearOfTools(page.getByRole('region', { name: 'Synthesis' }))
    await expect(button(page, 'Save synthesis')).toBeInViewport({ ratio: 1 })
    await page.getByText('Compare with first attempt').tap()
    await expect(page.getByText(attempt, { exact: true })).toBeVisible()
    await button(page, 'Append attempt to draft').tap()
    await expect(writer).toHaveValue(draft + '\n\n' + attempt)
    await button(page, 'Back to sources and ideas').tap()
    await expect(button(page, 'Hide sources')).toBeInViewport({ ratio: 1 })
    await page.reload()
    await button(page, 'Resume draft').tap()
    await expect(writer).toHaveValue(draft + '\n\n' + attempt)
  })

  test('a short narrow window keeps the focused evidence and writer clear of the toolbar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 360 })
    await page.goto('/#studio')
    const writer = editor(page)
    await expect(writer).toBeVisible()
    await page.keyboard.press('w')
    await expect(writer).toBeFocused()
    await clearOfTools(writer)
    await writer.fill('A correction with an example.')
    await expect(button(page, 'Resume draft')).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() => page.locator('.view-studio').evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(1)
    await writer.press('Escape')
    await page.keyboard.press('k')
    const last = page.locator('.studio-item').last()
    await expect(last).toBeFocused()
    await clearOfTools(last)
    await page.keyboard.press('w')
    await expect(writer).toBeFocused()
    await clearOfTools(writer)
    const back = button(page, 'Back to sources and ideas')
    await clearOfTools(back)
    await back.tap()
    await expect(button(page, 'Hide sources')).toBeFocused()
    await clearOfTools(last)
    await button(page, 'Resume draft').tap()
    // A locator key press can focus the editor itself, masking a missed tap.
    await expect(writer).toBeFocused()
    await expect(writer).toHaveValue('A correction with an example.')
    await page.keyboard.press('Control+Enter')
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Save synthesis' })).toBeVisible()
  })
})

test('the desktop board keeps its writing controls through a switch from the stacked layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 720 })
  await page.goto('/#studio')
  await button(page, 'Write').click()
  await editor(page).fill('Keep this synthesis across changes in layout.')
  await expect(button(page, 'Resume draft')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 760 })
  await expect(button(page, 'Back to sources and ideas')).toHaveCount(0)
  await expect(button(page, 'Write')).toBeVisible()
  await editor(page).press('Escape')
  await page.keyboard.press('w')
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue('Keep this synthesis across changes in layout.')
  await expect(button(page, 'Save synthesis')).toBeInViewport({ ratio: 1 })
})
