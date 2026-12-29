import type { Page } from '@playwright/test'
import type { Source } from '../../src/types'
import { epubFixture, pdfFixture } from '../reader/fixtures'
import { expect, test } from './harness'

test.describe.configure({ timeout: 90_000 })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const target = (page: Page) =>
  page.evaluate(() => Array.from(CSS.highlights.get('reader-target') ?? [], (r) => r.toString()))
const fraction = (page: Page) =>
  area(page).evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight))

async function load(page: Page, file: ReturnType<typeof epubFixture>) {
  await page.getByRole('button', { name: 'Import book', exact: true }).click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(page.getByRole('button', { name: 'Select text' })).toBeEnabled()
}

// Replay the location of an existing note, including legacy libraries which
// predate raw offsets. Recognition itself is exercised in ocr.pw.ts.
async function cite(page: Page, source: Omit<Source, 'bookId'>) {
  await page.evaluate((source) => {
    const bookId = decodeURIComponent(location.hash.split('/')[1])
    history.replaceState({ ...history.state, checkingSource: true, target: { bookId, ...source } }, '')
  }, source)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Citation preview' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Select text' })).toBeEnabled()
}

test('a cropped transcription keeps its position below an identical native PDF heading', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1240, height: 680 })
  await page.goto('/#library')
  const quote = 'Figure 1'
  const jpeg = await page.evaluate((text) => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 50
    const context = canvas.getContext('2d')!
    context.fillStyle = 'white'
    context.fillRect(0, 0, 200, 50)
    context.fillStyle = 'black'
    context.font = '30px sans-serif'
    context.fillText(text, 10, 35)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  }, quote)
  await load(
    page,
    pdfFixture(
      'BT /F1 15 Tf 26 550 Td (Figure 1) Tj ET\n' +
        'q 200 0 0 50 26 65 cm BI /W 200 /H 50 /CS /RGB /BPC 8 /F [/AHx /DCT] ID\n' +
        Buffer.from(jpeg, 'base64').toString('hex') +
        '>\nEI Q',
    ),
  )
  await cite(page, { page: 3, quote, fraction: 0.85 })
  await expect.poll(() => fraction(page)).toBeCloseTo(0.85, 2)
  await expect(area(page).getByText(quote, { exact: true })).not.toBeInViewport()
  expect(await target(page)).toEqual([])

  await cite(page, { page: 3, quote, start: 0, end: quote.length })
  await expect.poll(() => target(page)).toEqual([quote])
  await expect(area(page).getByText(quote, { exact: true })).toBeInViewport()
})

test('an older EPUB quote can resolve uniquely but a repeated line never jumps to its first copy', async ({
  page,
}) => {
  await page.goto('/#library')
  await load(page, epubFixture())
  const quote = 'Follow the movement of a single cloud above the horizon.'
  await cite(page, { page: 2, quote, start: 0, end: quote.length, fraction: 0.77 })
  await expect.poll(() => fraction(page)).toBeCloseTo(0.77, 2)
  expect(await target(page)).toEqual([])
  await cite(page, { page: 2, quote })
  await expect(area(page).locator('p')).toHaveCount(66)
  expect(await target(page)).toEqual([])
  const legacy = 'Rain in the distance.'
  await cite(page, { page: 2, quote: legacy })
  await expect.poll(() => target(page)).toEqual([legacy])
  await expect(area(page).getByText(legacy)).toBeInViewport()
})
