import type { Page } from '@playwright/test'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { epubFixture } from '../reader/fixtures'
import { expect, test } from './harness'

test.describe.configure({ timeout: 100_000 })
const quote = 'Field visits took place in spring.'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const area = (page: Page) => page.getByRole('region', { name: 'Reading area' })
const footnote = (page: Page) => area(page).getByText(quote, { exact: true })
const position = (page: Page) =>
  area(page).evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight))

async function illustrated(page: Page) {
  const sample = epubFixture()
  const files = unzipSync(sample.buffer)
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 540
    canvas.height = 120
    const context = canvas.getContext('2d')!
    context.fillStyle = '#41816d'
    context.fillRect(0, 0, 540, 120)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  })
  // A camera often stores a portrait as 540×120 plus an EXIF 90° rotation.
  const jpeg = Buffer.from(encoded, 'base64')
  const orientation = Buffer.from(
    'ffe1002245786966000049492a0008000000010012010300010000000600000000000000',
    'hex',
  )
  files['OPS/images/portrait.jpg'] = Buffer.concat([jpeg.subarray(0, 2), orientation, jpeg.subarray(2)])
  const cover = files['OPS/images/cover image.png']
  const oversized = new DataView(cover.buffer, cover.byteOffset, cover.byteLength)
  oversized.setUint32(16, 12000)
  oversized.setUint32(20, 8000)
  files['OPS/chapters/one.xhtml'] = strToU8(
    '<h1>Atlas</h1><p><a href="two.xhtml#note">Read footnote</a></p>' +
      '<p><a href="two.xhtml#plate">View plate</a></p>',
  )
  const rows = '<p>Snow cover varies across the lake.</p>'.repeat(20)
  files['OPS/chapters/two.xhtml'] = strToU8(
    '<h1>Sampling sites</h1>' +
      '<p><a href="#formula">View formula</a></p><p><a href="#transect">View transect</a></p>' +
      '<p><a href="#map">View map plate</a></p><p><a href="#absent">Missing reference</a></p>' +
      rows +
      '<img id="plate" src="../images/portrait.jpg" alt="First plate"/>' +
      '<img src="../images/portrait.jpg" alt="Second plate"/>' +
      '<img src="../images/portrait.jpg" alt="Third plate"/>' +
      '<aside id="note"><p>' +
      quote +
      '</p></aside>' +
      rows +
      '<svg id="transect" viewBox="0 0 100 40"><circle cx="50" cy="20" r="15" /></svg>' +
      rows +
      '<math id="formula" display="block"><mi>A</mi><mo>=</mo><mn>1</mn></math>' +
      rows +
      '<img id="map" src="../images/cover%20image.png" alt="Map of observation sites"/>' +
      rows,
  )
  return { ...sample, buffer: Buffer.from(zipSync(files)) }
}

async function open(page: Page, delayed = false) {
  if (delayed)
    await page.addInitScript(() => {
      const prototype = HTMLImageElement.prototype
      const src = Object.getOwnPropertyDescriptor(prototype, 'src')!
      Object.defineProperty(prototype, 'src', {
        ...src,
        set(value: string) {
          if (!value.startsWith('blob:')) return src.set!.call(this, value)
          this.addEventListener('release-plate', () => src.set!.call(this, value), { once: true })
        },
      })
    })
  await page.setViewportSize({ width: 1240, height: 740 })
  await page.goto('/#library')
  await button(page, 'Import book').click()
  await page.getByLabel('Import book file').setInputFiles(await illustrated(page))
  await expect(button(page, 'Read footnote')).toBeVisible()
}

async function release(page: Page, n: number) {
  const image = area(page).locator('img').nth(n)
  await image.dispatchEvent('release-plate')
  await expect(image).toHaveJSProperty('naturalHeight', 540)
}

test('a footnote stays in view as photographs load, until the reader scrolls away', async ({ page }) => {
  await open(page, true)
  await button(page, 'Read footnote').click()
  await expect(footnote(page)).toBeInViewport()
  const height = () => area(page).evaluate((el) => el.scrollHeight)
  const before = await height()
  const top = async () => (await footnote(page).boundingBox())!.y
  const start = await top()
  await release(page, 0)
  await release(page, 1)
  await expect.poll(height).toBeGreaterThan(before + 600)
  await expect.poll(async () => Math.abs((await top()) - start)).toBeLessThan(6)
  await area(page).evaluate((el) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.83))
  await expect
    .poll(() => page.locator('.reader-progress i').evaluate((el) => parseFloat(el.style.width)))
    .toBeGreaterThan(90)
  await release(page, 2)
  await expect.poll(() => position(page)).toBeCloseTo(0.83, 2)
  await expect(footnote(page)).not.toBeInViewport()
})

test('late figures respect citation preview and adopting a source position', async ({ page }) => {
  await open(page, true)
  await page.evaluate((quote) => {
    const bookId = decodeURIComponent(location.hash.split('/')[1])
    history.replaceState(
      { ...history.state, checkingSource: true, target: { bookId, page: 2, quote } },
      '',
    )
  }, quote)
  await page.reload()
  const preview = page.getByRole('region', { name: 'Citation preview' })
  await expect(preview).toContainText('Saved at section 1')
  await expect(footnote(page)).toBeInViewport()
  await release(page, 0)
  await release(page, 1)
  await expect(footnote(page)).toBeInViewport()
  await expect(preview).toContainText('Saved at section 1')
  await button(page, 'Read from here').click()
  await release(page, 2)
  await expect(footnote(page)).toBeInViewport()
  await expect(preview).toHaveCount(0)
})

test('links land on illustrated, mathematical and blocked targets without changing the text', async ({
  page,
}) => {
  await open(page)
  await button(page, 'View plate').click()
  const plate = area(page).getByAltText('First plate')
  await expect(plate).toHaveJSProperty('naturalHeight', 540)
  await expect(plate).toBeInViewport()
  await button(page, 'View formula').click()
  await expect(area(page).locator('math')).toBeInViewport()
  await button(page, 'View transect').click()
  await expect(area(page).locator('svg')).toBeInViewport()
  await button(page, 'View map plate').click()
  await expect(
    area(page).getByRole('img', { name: 'Image too large. Map of observation sites' }),
  ).toBeInViewport()
  await expect(area(page).locator('.reader-body')).not.toContainText('Image too large')
  await expect(area(page).locator('img')).toHaveCount(3)
  await button(page, 'Missing reference').click()
  await expect(page.getByText(/Reference not found/).first()).toBeVisible()
  await expect(area(page).getByRole('heading', { name: 'Sampling sites' })).toBeInViewport()
})
