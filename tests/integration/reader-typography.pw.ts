import { strToU8, unzipSync, zipSync } from 'fflate'
import type { Page } from '@playwright/test'
import { expect, test } from './harness'
import { epubFixture } from '../reader/fixtures'

const field = '🌙 Cafe\u0301 oﬃce co\u00adoperate. The symbol x² differs from x2.'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const highlighted = (p: Page, name = 'target') =>
  p.evaluate((key) => [...(CSS.highlights.get('reader-' + key) || [])].map((r) => r.toString()), name)
test('EPUB scans and Find jump to the original glyphs, preserving math distinctions', async ({
  page,
}) => {
  const file = epubFixture()
  const entries = unzipSync(file.buffer)
  entries['OPS/chapters/one.xhtml'] = strToU8(
    '<html><body><h1>Accents</h1><p>' + field + '</p></body></html>',
  )
  file.buffer = Buffer.from(zipSync(entries))
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  const area = page.getByRole('region', { name: 'Reading area' })
  await expect(area.locator('p')).toHaveText(field)
  await button(page, 'Next section').click()
  await expect(area.getByText('After dark')).toBeVisible()
  await page.keyboard.press('Control+k')
  const query = page.getByRole('textbox', { name: 'Search workspace' })
  await query.fill('Café office cooperate')
  await query.press('Control+Enter')
  const printed = 'Cafe\u0301 oﬃce co\u00adoperate'
  await expect(page.getByRole('dialog').locator('mark')).toHaveText(printed)
  await query.press('Enter')
  await expect.poll(() => highlighted(page)).toEqual([printed])
  await page.keyboard.press('f')
  const find = page.getByRole('searchbox', { name: 'Find in book' })
  for (const [term, actual] of [
    ['café', 'Cafe\u0301'],
    ['OFFICE', 'oﬃce'],
    ['COOPERATE', 'co\u00adoperate'],
    ['x2', 'x2'],
    ['x²', 'x²'],
  ]) {
    await find.fill(term)
    await expect.poll(() => highlighted(page, 'search')).toEqual([actual])
    await expect(page.getByText('1 match', { exact: true })).toBeVisible()
    await find.press('Enter')
    await expect.poll(() => highlighted(page)).toEqual([actual])
  }
  await find.press('Escape')
  await expect(area.locator('p')).toHaveText(field)
})
