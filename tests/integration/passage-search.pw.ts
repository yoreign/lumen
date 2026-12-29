import { expect, goToDesk, test } from './harness'
import { pdfFixture } from '../reader/fixtures'
import type { Page } from '@playwright/test'

function target(page: Page) {
  return page.evaluate(() =>
    Array.from(CSS.highlights.get('reader-target') ?? []).map((r) => r.toString()),
  )
}

test('keyboard search across book interiors returns a quoted EPUB passage', async ({ page }) => {
  await goToDesk(page)
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  await search.fill('darker water')
  await search.press('Control+Enter')
  await expect(page.getByText('1 matching page', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog').locator('mark')).toHaveText('darker water')
  await expect(search).toBeFocused()
  await search.press('Enter')
  await expect(page.getByLabel('Jump to section')).toHaveValue('1')
  await expect.poll(() => target(page)).toEqual(['darker water'])
  // The page is already open in this tab. A new search can navigate within it.
  await page.keyboard.press('Control+k')
  await search.fill('evaporation')
  await page.getByRole('button', { name: 'Search inside books' }).click()
  await page.getByRole('button', { name: /Living Systems.*evaporation/ }).click()
  await expect(page.getByLabel('Jump to section')).toHaveValue('5')
  await expect.poll(() => target(page)).toEqual(['evaporation'])
})

test('cross-book search covers imported PDFs, empty results and query changes on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/#library')
  await page.getByRole('button', { name: 'Import book', exact: true }).click()
  await page.getByLabel('Import book file').setInputFiles(pdfFixture())
  await expect(page.getByText('First page with selectable text.')).toBeVisible()
  await page.keyboard.press('Control+k')
  const search = page.getByRole('textbox', { name: 'Search workspace' })
  const run = page.getByRole('button', { name: 'Search inside books' })
  await search.fill('no such phrase in these files')
  await run.click()
  await expect(page.getByText(/No matching passages/)).toBeVisible()
  await search.fill('another   chance')
  await run.click()
  const result = page.getByRole('button', { name: /Recall reader.*Another chance/ })
  await expect(result).toBeInViewport()
  await result.click()
  await expect(page.getByLabel('Jump to page')).toHaveValue('2')
  await expect.poll(() => target(page)).toEqual(['Another chance'])
  await page.keyboard.press('Control+k')
  await search.fill('the')
  await search.press('Control+Enter')
  await search.fill('Feedback loops')
  await search.press('Enter')
  await expect(page.getByRole('heading', { name: 'Feedback loops' })).toBeVisible()
})
