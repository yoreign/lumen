import type { Page } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { diagramFixture, epubFixture } from '../reader/fixtures'
import { expect, test } from './harness'

test.describe.configure({ timeout: 60_000 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const frame = (page: Page) => page.getByRole('group', { name: 'Crop area' })
const editor = (page: Page) => page.getByRole('region', { name: 'Flashcard image' })

async function open(page: Page, file = diagramFixture()) {
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(file)
  await expect(button(page, 'Capture diagram')).toBeEnabled({ timeout: 15_000 })
}

async function scan(page: Page) {
  await open(page)
  await button(page, 'Next page').click()
  await button(page, 'Next page').click()
  await expect(page.getByText(/no selectable text/)).toBeVisible({ timeout: 15_000 })
}

async function selection(page: Page) {
  const value = await page.locator('#capture-position').textContent()
  const [x, y, width, height, pageW, pageH] = value!.match(/\d+/g)!.map(Number)
  return { x, y, width, height, pageW, pageH }
}

// Freeze the original PDF pixels before the flashcard editor takes focus.
// This checks the unfiltered page and the decoded crop independently of
// palette inversion, highlight overlays and repaints behind the modal.
async function submitAndCheckPixels(
  page: Page,
  area: Awaited<ReturnType<typeof selection>>,
  submit: () => Promise<void>,
) {
  const original = await page
    .locator('.reader-body canvas')
    .evaluateHandle(
      (canvas: HTMLCanvasElement, { x, y, width, height }) =>
        canvas.getContext('2d')!.getImageData(x, y, width, height),
      area,
    )
  try {
    await submit()
    const image = editor(page).locator('img')
    await expect(image).toBeVisible()
    const result = await image.evaluate(async (image: HTMLImageElement, source) => {
      await image.decode()
      const bitmap = await createImageBitmap(image)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const copy = ctx.getImageData(0, 0, source.width, source.height).data
      const pixels = source.data
      let different = 0
      for (let i = 0; i < copy.length; i++) if (Math.abs(copy[i] - pixels[i]) > 3) different++
      return { width: canvas.width, height: canvas.height, different }
    }, original)
    expect(result).toEqual({ width: area.width, height: area.height, different: 0 })
  } finally {
    await original.dispose()
  }
}

test('keyboard capture preserves reading position and produces a cited image card from a scan', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await scan(page)
  await button(page, 'Reading preferences').click()
  await button(page, 'Night').click()
  await button(page, 'Close preferences').click()
  const viewport = page.getByRole('region', { name: 'Reading area' })
  const top = await viewport.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
    return el.scrollTop
  })
  expect(top).toBeGreaterThan(0)
  await page.keyboard.press('i')
  await expect(frame(page)).toBeFocused()
  const initial = await selection(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowUp')
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  const adjusted = await selection(page)
  expect(adjusted.x).toBeGreaterThan(initial.x)
  expect(adjusted.height).toBeLessThan(initial.height)
  expect(adjusted.width).toBe(initial.width - 1)
  await page.keyboard.press('Escape')
  await expect(frame(page)).toHaveCount(0)
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(top)
  await page.keyboard.press('i')
  await expect(frame(page)).toBeFocused()
  await page.keyboard.press('f')
  const area = await selection(page)
  expect(area).toMatchObject({ x: 0, y: 0, width: area.pageW, height: area.pageH })
  await submitAndCheckPixels(page, area, () => page.keyboard.press('Enter'))
  await expect(page.locator('.lc-form-source')).toContainText('Recall reader · Page 3')
  const front = 'Which color has the highest bar?'
  await page.getByLabel('Front', { exact: true }).fill(front)
  await page.getByLabel('Back', { exact: true }).fill('Gold')
  await editor(page).getByLabel('Image description').fill('Four bars')
  await button(page, 'Add mask').click()
  await page.keyboard.press('Control+Enter')
  await expect(page.getByText('Flashcard saved', { exact: true })).toBeVisible()
  expect(await viewport.evaluate((el) => el.scrollTop)).toBe(top)
  await button(page, 'Previous page').click()
  await expect(page.getByText('Another chance to remember.')).toBeVisible()
  await page.goto('/#cards')
  await page.reload()
  await page.getByRole('textbox', { name: 'Search flashcards' }).fill(front)
  await page.getByRole('button', { name: /Which color has/ }).click()
  await expect(page.getByRole('img', { name: 'Four bars' })).toBeVisible()
  await page.getByRole('button', { name: /Recall reader.*p\. 3/ }).click()
  await expect(page.getByText(/no selectable text/)).toBeVisible()
  await expect(page.getByLabel('Jump to page')).toHaveValue('3')
})

test('pointer crop supports moving, corner resizing and retry without duplicating a card or losing highlights', async ({
  page,
}) => {
  await open(page)
  await page.keyboard.press('s')
  await expect(page.getByRole('group', { name: 'Passage actions' })).toBeVisible()
  await page.keyboard.press('Shift+h')
  const highlights = () =>
    page.evaluate(() =>
      [...(CSS.highlights.get('reader-yellow') || [])].map((range) => range.toString()),
    )
  await expect.poll(highlights).toEqual(['First page with selectable text.'])
  await button(page, 'Capture diagram').click()
  const bounds = (await frame(page).boundingBox())!
  const drag = async (fromX: number, fromY: number, toX: number, toY: number) => {
    await page.mouse.move(bounds.x + fromX * bounds.width, bounds.y + fromY * bounds.height)
    await page.mouse.down()
    await page.mouse.move(bounds.x + toX * bounds.width, bounds.y + toY * bounds.height, { steps: 3 })
    await page.mouse.up()
  }
  await drag(0.02, 0.03, 0.75, 0.36)
  const drawn = await selection(page)
  expect(drawn.width / drawn.pageW).toBeCloseTo(0.73, 2)
  expect(drawn.height / drawn.pageH).toBeCloseTo(0.33, 2)
  await drag(0.75, 0.36, 0.9, 0.42)
  const resized = await selection(page)
  expect(resized.width).toBeGreaterThan(drawn.width)
  expect(resized.height).toBeGreaterThan(drawn.height)
  await drag(0.4, 0.2, 0.42, 0.23)
  const moved = await selection(page)
  expect(moved).toMatchObject({ width: resized.width, height: resized.height })
  expect(moved.x).toBeGreaterThan(resized.x)
  expect(moved.y).toBeGreaterThan(resized.y)
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = original
      setTimeout(() => callback(null), 100)
    }
  })
  await button(page, 'Use image').evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
  })
  await expect(page.getByRole('alert')).toContainText('Unable to copy')
  expect(await selection(page)).toEqual(moved)
  await submitAndCheckPixels(page, moved, () => button(page, 'Use image').click())
  await button(page, 'Cancel').click()
  await expect(editor(page)).toHaveCount(0)
  await expect.poll(highlights).toEqual(['First page with selectable text.'])
})

test.describe('phone capture', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2 })
  test('high-DPI touch selection survives orientation changes', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 320, height: 660 })
    await scan(page)
    await button(page, 'Capture diagram').tap()
    await expect(frame(page)).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Use image')).toBeInViewport({ ratio: 1 })
    await button(page, 'Full page').tap()
    const bounds = (await frame(page).boundingBox())!
    if (browserName === 'chromium') {
      // Use a touch drag that stops on the crop. Ending a fast raw swipe
      // can make Chromium consume the next tap to stop a fling.
      const cdp = await page.context().newCDPSession(page)
      try {
        await cdp.send('Input.synthesizeScrollGesture', {
          gestureSourceType: 'touch',
          x: bounds.x + 0.1 * bounds.width,
          y: bounds.y + 0.1 * bounds.height,
          xDistance: 0.8 * bounds.width,
          yDistance: 0.75 * bounds.height,
          preventFling: true,
        })
      } finally {
        await cdp.detach()
      }
    } else {
      await page.mouse.move(bounds.x + 0.1 * bounds.width, bounds.y + 0.1 * bounds.height)
      await page.mouse.down()
      await page.mouse.move(bounds.x + 0.9 * bounds.width, bounds.y + 0.85 * bounds.height)
      await page.mouse.up()
    }
    await expect(button(page, 'Use image')).toBeEnabled()
    expect(await frame(page).boundingBox()).toEqual(bounds)
    const moved = await selection(page)
    expect(moved.width / moved.pageW).toBeCloseTo(0.8, 1)
    expect(moved.height / moved.pageH).toBeCloseTo(0.75, 1)
    expect(moved.pageW).toBeGreaterThan(320)
    await page.setViewportSize({ width: 640, height: 340 })
    await expect(frame(page)).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Use image')).toBeInViewport({ ratio: 1 })
    expect(await selection(page)).toEqual(moved)
    await button(page, 'Use image').tap()
    const image = editor(page).locator('img')
    await expect(image).toBeVisible()
    await expect(image).toHaveJSProperty('naturalWidth', moved.width)
    await expect(image).toHaveJSProperty('naturalHeight', moved.height)
  })
})

test('EPUB capture browses local raster images and scales a full illustration to card size', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('unwanted.invalid')) requests.push(request.url())
  })
  const book = epubFixture()
  const files = unzipSync(book.buffer)
  const chapter = 'OPS/chapters/one.xhtml'
  files[chapter] = strToU8(
    strFromU8(files[chapter]).replace(
      '<math',
      '<img src="../images/second.png" alt="Second illustration" /><math',
    ),
  )
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3072
    canvas.height = 1536
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#208567'
    ctx.fillRect(0, 0, 3072, 1536)
    return canvas.toDataURL().split(',')[1]
  })
  files['OPS/images/second.png'] = Buffer.from(png, 'base64')
  await open(page, { ...book, buffer: Buffer.from(zipSync(files)) })
  await expect(page.getByAltText('Second illustration')).toHaveJSProperty('naturalWidth', 3072)
  await page.keyboard.press('i')
  await expect(frame(page)).toBeFocused()
  if (await button(page, 'Previous illustration').isEnabled())
    await button(page, 'Previous illustration').click()
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible()
  await button(page, 'Next illustration').click()
  await expect(button(page, 'Next illustration')).toBeDisabled()
  await button(page, 'Full image').click()
  await expect(page.getByText('2048 × 1024 px')).toBeVisible()
  await button(page, 'Use image').click()
  const image = editor(page).locator('img')
  await expect(image).toHaveJSProperty('naturalWidth', 2048)
  await expect(image).toHaveJSProperty('naturalHeight', 1024)
  await expect(page.locator('.lc-form-source')).toContainText('Field Notes · Section 1')
  expect(requests).toEqual([])
})
