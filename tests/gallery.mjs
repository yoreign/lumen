// Offline verification of the exact standalone HTML. setContent also allows
// this to run in managed test browsers that disable navigation to file URLs.
import { chromium } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { AxeBuilder } from '@axe-core/playwright'

const gallery = process.argv[2] || 'release/Lumen-tour.html'
const html = readFileSync(gallery, 'utf8')
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
const browser = await chromium.launch({ executablePath })
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, offline: true })
  const page = await context.newPage()
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 200))
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/^https?:/, (route) => {
    errors.push('external request')
    return route.abort()
  })
  page.setDefaultTimeout(12000)
  const check = async () => {
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    assert.deepEqual(
      result.violations.map((issue) => [issue.id, issue.nodes[0].failureSummary]),
      [],
    )
  }
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  await check()
  await page.keyboard.press('4')
  await page.keyboard.press('k')
  assert.equal(await page.locator('#mode').innerText(), 'Flow')
  await page.keyboard.press('p')
  await page.setViewportSize({ width: 320, height: 640 })
  await check()
  await page.keyboard.press('f')
  assert.ok(await page.locator('#zoom').isVisible())
  await page.keyboard.press('Escape')
  await page.locator('#how').click()
  assert.ok(await page.locator('#start').isVisible())
  assert.equal(await page.locator('#link').getAttribute('href'), 'http://127.0.0.1:4173/#flow')
  await check()
  await page.keyboard.press('Escape')
  const widths = [320, 375, 768, 900, 1050, 1280, 1600]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await page.keyboard.press('1')
    for (const phone of [false, true]) {
      await page.locator(phone ? '#phone' : '#wide').click()
      const shots = new Set()
      for (let i = 0; i < 12; i++) {
        const { content, w, h, description } = await page.locator('#shot').evaluate(async (img) => {
          await img.decode()
          return {
            content: document.body.scrollWidth,
            w: img.naturalWidth,
            h: img.naturalHeight,
            description: img.alt,
          }
        })
        assert.ok(content <= width + 1, `Overflow at ${width}px on image ${i + 1}`)
        assert.deepEqual([w, h], phone ? [390, 844] : [1440, 960])
        assert.ok(description)
        const detail = page.locator('#tasks [aria-pressed="true"] small')
        if (phone) {
          assert.equal(await detail.locator('kbd').count(), 0)
          if (i === 1) assert.match(await detail.innerText(), /text icon at bottom left/)
          if (i === 2) assert.match(await detail.innerText(), /Practice/)
          if (i === 4) assert.match(await detail.innerText(), /Mind map/)
          if (i === 5) assert.match(await detail.innerText(), /Try sample train/)
          if (i === 6) assert.match(await detail.innerText(), /Think together/)
          if (i === 8) assert.match(await detail.innerText(), /Save main note/)
          if (i === 10) assert.match(await detail.innerText(), /Check against sources/)
          if (i === 11) assert.match(await detail.innerText(), /Open source map/)
        } else if (i === 2) {
          assert.deepEqual(await detail.locator('kbd').allTextContents(), [
            'Ctrl / ⌘',
            'Shift',
            'Enter',
            'G',
            'O',
            'Space',
          ])
        }
        shots.add(description)
        await page.keyboard.press('j')
      }
      assert.equal(shots.size, 12)
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline gallery checked across',
    widths.length,
    'widths, 24 screenshots, keyboard navigation and three automated accessibility scans.',
  )
} finally {
  await browser.close()
}
