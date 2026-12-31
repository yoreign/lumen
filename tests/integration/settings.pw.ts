import { withBlockedWrite } from './blocked'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, goToDesk, test } from './harness'

test('the local save indicator opens backups and the section shortcuts keep the last export visible', async ({
  page,
}) => {
  await goToDesk(page)
  await page.getByRole('button', { name: /Library saved/ }).click()
  const dialog = page.getByRole('dialog')
  const nav = dialog.getByRole('navigation', { name: 'Settings sections' })
  const active = nav.locator('[aria-current]')
  await expect(active).toHaveAccessibleName('Backups')
  const save = dialog.getByRole('button', { name: 'Export backup' })
  await expect(save).toBeInViewport({ ratio: 1 })
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()])
  expect(download.suggestedFilename()).toMatch(/^Lumen-\d{4}-\d\d-\d\d\.lumen$/)
  expect(await download.failure()).toBeNull()
  for (const label of ['General', 'Offline', 'Help', 'Backups']) {
    await nav.getByRole('button', { name: label, exact: true }).click()
    await expect(active).toHaveAccessibleName(label)
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport({ ratio: 1 })
  }
  await expect(dialog.getByText(/Backup prepared/)).toBeInViewport()
  await dialog.getByRole('button', { name: /Verify backup and check storage/ }).click()
  await dialog.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(active).toHaveAccessibleName('Backups')
  await expect(save).toBeInViewport({ ratio: 1 })
})

test('the phone Desk distinguishes examples and leaves samples untouched on cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await goToDesk(page)
  await expect(page.locator('.hero')).toContainText('3 example decks')
  const manage = page.getByRole('button', { name: 'Manage examples' })
  await expect(manage).toBeInViewport({ ratio: 1 })
  await manage.click()
  const dialog = page.getByRole('dialog')
  const nav = dialog.getByRole('navigation', { name: 'Settings sections' })
  await expect(nav.locator('[aria-current]')).toHaveAccessibleName('Examples')
  await expect(dialog.getByRole('button', { name: 'Remove examples' })).toBeInViewport()
  await expect(dialog.getByText('Start fresh', { exact: true })).not.toBeInViewport()
  const title = dialog.getByRole('heading', { name: 'Settings', exact: true })
  expect(await title.evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(36)
  await nav.getByRole('button', { name: 'Backups' }).click()
  await expect(dialog.getByRole('button', { name: 'Export backup' })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: 'Restore backup' })).toBeInViewport({ ratio: 1 })
  for (const width of [320, 390, 450, 620, 735, 900, 1280]) {
    await page.setViewportSize({ width, height: 650 })
    expect(
      await dialog.evaluate((d) =>
        [d, ...d.querySelectorAll('.settings-nav,.settings-scroll, .settings-section')].every(
          (e) => e.scrollWidth <= e.clientWidth + 1,
        ),
      ),
      String(width),
    ).toBe(true)
  }
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    report.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
  ).toEqual([])
  await nav.getByRole('button', { name: 'Examples' }).click()
  await dialog.getByRole('button', { name: 'Remove examples' }).click()
  await expect(dialog.getByRole('heading', { name: 'Remove example library?' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.reload()
  await expect(manage).toBeVisible()
  await expect(page.getByRole('heading', { name: '12 flashcards to review' })).toBeVisible()
})

test('the desktop save status stays in place during a slow write', async ({ page }) => {
  await page.setViewportSize({ width: 901, height: 720 })
  await goToDesk(page)
  const saved = page.getByRole('button', { name: /Library saved/ })
  const search = page.getByRole('button', { name: 'Search workspace' })
  await page.evaluate(() => document.fonts.ready)
  const position = await saved.boundingBox()
  const searchBox = await search.boundingBox()
  await page.keyboard.press('n')
  const title = page.getByLabel('Note title', { exact: true })
  await title.fill('A longer save')
  await withBlockedWrite(page, async () => {
    await title.press('Control+Enter')
    const saving = page.getByRole('button', { name: /Saving library/ })
    await expect(saving).toBeVisible()
    await expect(page.getByText('Saving… Keep this tab open.')).toBeVisible()
    expect(await saving.boundingBox()).toEqual(position)
    expect(await search.boundingBox()).toEqual(searchBox)
  })
  await expect(saved).toBeVisible()
  expect(await saved.boundingBox()).toEqual(position)
})

test.describe('touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 600 } })
  test('Desk actions, search and the connector picker fit a narrow phone', async ({ page }) => {
    await goToDesk(page)
    await page.evaluate(() => document.fonts.ready)
    const links = page.locator('.section-title .inline-action')
    expect(await links.count()).toBeGreaterThan(1)
    expect(await links.evaluateAll((items) => items.every((el) => el.clientHeight >= 40))).toBe(true)
    await page.getByRole('button', { name: 'Search workspace' }).tap()
    const search = page.getByRole('textbox', { name: 'Search workspace' })
    await expect(search).toBeFocused()
    expect(
      await search.evaluate((el: HTMLInputElement) => {
        const style = getComputedStyle(el, '::placeholder')
        const context = document.createElement('canvas').getContext('2d')!
        context.font = style.fontSize + ' ' + style.fontFamily
        return context.measureText(el.placeholder).width <= el.clientWidth
      }),
    ).toBe(true)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Manage examples' }).tap()
    await page.getByRole('button', { name: 'General' }).tap()
    const selector = page.getByRole('combobox', { name: 'AI connector' })
    for (const width of [320, 390, 480]) {
      await page.setViewportSize({ width, height: 680 })
      await expect(selector).toBeVisible()
      expect(
        await selector.evaluate(
          (el: HTMLSelectElement) => el.parentElement!.clientWidth - el.offsetWidth,
        ),
      ).toBeLessThanOrEqual(1)
    }
  })
})
