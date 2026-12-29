import type { Page } from '@playwright/test'
import { pdfFixture } from '../reader/fixtures'
import { downloadBackup } from './download'
import { expect, test } from './harness'

test.describe.configure({ timeout: 90_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const frame = (page: Page) => page.getByRole('group', { name: 'Crop area' })
const editor = (page: Page) => page.getByRole('textbox', { name: 'Check the text' })

// A real JPEG in a PDF image stream on page 3. No text layer or alternative text.
async function scannedPdf(page: Page) {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1290
    canvas.height = 1800
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'black'
    ctx.font = '65px sans-serif'
    ctx.fillText('Sunlight warms the lake.', 120, 260)
    ctx.fillText('Ice reflects light.', 120, 860)
    ctx.fillText('Water stores heat.', 120, 1450)
    return canvas.toDataURL('image/jpeg', 0.97).split(',')[1]
  })
  return pdfFixture(
    'q 430 0 0 600 0 0 cm BI /W 1290 /H 1800 /CS /RGB /BPC 8 /F [/AHx /DCT] ID\n' +
      Buffer.from(encoded, 'base64').toString('hex') +
      '>\nEI Q',
  )
}

async function open(page: Page, file?: ReturnType<typeof pdfFixture>) {
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file ?? (await scannedPdf(page)))
  await expect(button(page, 'Capture diagram')).toBeEnabled({ timeout: 15_000 })
  await button(page, 'Next page').click()
  await button(page, 'Next page').click()
  await expect(button(page, 'Read text from scan')).toBeVisible({ timeout: 15_000 })
}

test('only an explicit command reads a full scan, even after an offline restart, and a corrected note links back', async ({
  page,
  context,
  browserName,
}) => {
  test.setTimeout(180_000)
  const remote: string[] = []
  const workers: string[] = []
  await page.goto('/#library')
  const origin = new URL(page.url()).origin
  context.on('request', (r) => {
    const url = new URL(r.url())
    if (url.protocol.startsWith('http') && (url.origin !== origin || r.method() !== 'GET'))
      remote.push(r.url())
  })
  page.on('worker', (w) => {
    if (w.url().includes('ocr.worker')) workers.push(w.url())
  })
  await button(page, 'Settings').click()
  await button(page, 'Enable offline access').click()
  await expect(page.getByText('Ready offline in this browser.', { exact: true })).toBeVisible({
    timeout: 90_000,
  })
  await context.setOffline(true)
  try {
    const response = await page.reload()
    expect(response?.fromServiceWorker()).toBe(true)
    expect(await page.evaluate(() => navigator.onLine)).toBe(false)
    await open(page)
    const dbs = () =>
      page.evaluate(async () => (await indexedDB.databases()).map((db) => db.name).sort())
    const before = await dbs()
    await page.keyboard.press('s')
    await expect(frame(page)).toBeFocused()
    await expect(frame(page)).toHaveAttribute('data-full', 'true')
    expect(workers).toHaveLength(0)
    await page.keyboard.press('Enter')
    await expect(editor(page)).toHaveValue(
      /Sunlight warms the lake.\s+Ice reflects light.\s+Water stores heat/i,
      { timeout: 45_000 },
    )
    if (browserName === 'chromium') expect(workers).toHaveLength(1)
    expect(await dbs()).toEqual(before)
    const quote = 'Sunlight warms the lake.'
    await editor(page).fill('   ' + quote + '\n')
    await editor(page).press('Control+Enter')
    await expect(page.locator('.source-quote')).toHaveText(quote)
    const title = 'Incoming solar energy'
    await page.getByLabel('Note title').fill(title)
    await page.getByLabel('Note', { exact: true }).fill('What changes when ice gives way to water?')
    await page.keyboard.press('Control+Enter')
    await button(page, 'Previous page').click()
    await expect(page.getByText('Another chance to remember.')).toBeVisible()
    await button(page, 'Notebook').click()
    await page.locator('.reader-linked').filter({ hasText: title }).click()
    await expect(page.locator('.source-quote')).toContainText(quote)
    await page.locator('.source-quote button').click()
    await expect(button(page, 'Read text from scan')).toBeVisible()
    await expect(page.getByLabel('Jump to page')).toHaveValue('3')
    expect(remote).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})

test('a phone crop reads only its middle line, protects edits and creates a cited text card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 660 })
  await page.goto('/#library')
  await open(page)
  await page.keyboard.press('i')
  await expect(frame(page)).toBeFocused()
  await page.keyboard.press('f')
  const bounds = (await frame(page).boundingBox())!
  await page.mouse.move(bounds.x + 0.04 * bounds.width, bounds.y + 0.37 * bounds.height)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 0.89 * bounds.width, bounds.y + 0.57 * bounds.height)
  await page.mouse.up()
  await page.keyboard.press('t')
  await expect(editor(page)).toHaveValue(/^Ice reflects light\.?$/i, { timeout: 45_000 })
  await expect(button(page, 'New note')).toBeInViewport({ ratio: 1 })
  await button(page, 'Enlarge scan').click()
  await expect(button(page, 'Enlarge scan')).toHaveAttribute('aria-pressed', 'true')
  const quote = 'Ice reflects light'
  await editor(page).fill('   ')
  await expect(button(page, 'Make card')).toBeDisabled()
  const edited = '  ' + quote + '\n'
  await editor(page).fill(edited)
  await editor(page).press('Escape')
  await button(page, 'Keep editing').click()
  await expect(editor(page)).toHaveValue(edited)
  await page.setViewportSize({ width: 640, height: 340 })
  await expect(button(page, 'Make card')).toBeInViewport({ ratio: 1 })
  await editor(page).press('Control+Shift+Enter')
  await expect(page.getByLabel('Back', { exact: true })).toHaveValue(quote)
  await expect(page.getByRole('region', { name: 'Card image' })).toHaveCount(0)
  await expect(page.locator('.lc-form-source')).toContainText('Recall reader · Page 3')
  const front = 'What happens to some incident sunlight at the ice?'
  await page.getByLabel('Front', { exact: true }).fill(front)
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Card saved', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 1240, height: 840 })
  await button(page, 'Settings').click()
  const { data } = await downloadBackup(page)
  const card = data.cards.find((c) => c.front === front)
  expect(card?.back).toBe(quote)
  expect(card?.figure).toBeUndefined()
  expect(card?.source).toMatchObject({ page: 3, quote })
  expect(card?.source?.fraction).toBeCloseTo(0.47, 1)
})

test('cancel while the language model loads, then recover manually from a missing model', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Interception of dedicated worker requests requires Chromium')
  await page.goto('/#library')
  await open(page)
  let attempts = 0
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await context.route('**/ocr/eng.bin', async (route) => {
    if (++attempts === 1) await gate
    await route.fulfill({ status: 404 }).catch(() => {})
  })
  try {
    await button(page, 'Read text from scan').click()
    await expect(frame(page)).toBeFocused()
    await page.keyboard.press('Shift+ArrowLeft')
    const position = await page.locator('#capture-position').textContent()
    await button(page, 'Read text').click()
    await expect.poll(() => attempts).toBe(1)
    await button(page, 'Cancel recognition').click()
    await expect(frame(page)).toBeFocused()
    await expect.poll(() => page.workers().filter((w) => w.url().includes('ocr.worker'))).toHaveLength(0)
    await expect(page.locator('#capture-position')).toHaveText(position!)
    release()
    await page.keyboard.press('t')
    await expect(page.getByRole('status').filter({ hasText: 'Couldn’t read this area' })).toBeVisible()
    await expect(editor(page)).toHaveValue('')
    await expect(button(page, 'New note')).toBeDisabled()
    await editor(page).fill('Water stores heat.')
    await button(page, 'New note').click()
    await expect(page.locator('.source-quote')).toHaveText('Water stores heat.')
    expect(attempts).toBe(2)
  } finally {
    release()
  }
})

test('an empty area allows manual transcription or return to the same image card crop', async ({
  page,
}) => {
  await page.goto('/#library')
  await open(page, pdfFixture('q Q'))
  await page.keyboard.press('i')
  await expect(frame(page)).toBeFocused()
  await page.keyboard.press('t')
  await expect(page.getByText(/No printed text found/)).toBeVisible({ timeout: 45_000 })
  await expect(button(page, 'New note')).toBeDisabled()
  await editor(page).fill('Temporary')
  await button(page, 'Back to crop').click()
  await button(page, 'Discard edits').click()
  await expect(frame(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Card image' }).locator('img')).toBeVisible()
})
