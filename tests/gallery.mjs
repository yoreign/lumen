// Offline verification of the exact standalone HTML. setContent also allows
// this to run in managed test browsers that disable navigation to file URLs.
import { chromium } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { AxeBuilder } from '@axe-core/playwright'

const gallery = process.argv[2] || 'release/Lumen-tour.html'
const html = readFileSync(gallery, 'utf8')
const dual = html.includes('data-appearance="moonlight"')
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
  let scans = 0
  const check = async () => {
    scans++
    await page.evaluate(async () => {
      await Promise.allSettled(document.getAnimations().map((animation) => animation.finished))
    })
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
  const theme = async (appearance) => {
    assert.equal(await page.locator('html').getAttribute('data-appearance'), appearance)
    assert.equal(await page.locator('#day').isVisible(), dual)
    assert.equal(await page.locator('#moonlight').isVisible(), dual)
    if (dual) {
      const group = page.getByRole('group', { name: 'Appearance' })
      assert.equal(await group.getByRole('button', { pressed: true }).getAttribute('id'), appearance)
    }
    const base = 'http://127.0.0.1:4173/' + (appearance === 'moonlight' ? '?theme=moonlight' : '')
    const mode = await page.locator('#mode').innerText()
    assert.equal(await page.locator('#guide').getAttribute('href'), base + '#tour')
    const route = mode === 'Connections' ? 'atlas' : mode.toLowerCase()
    assert.equal(await page.locator('#link').getAttribute('href'), base + '#' + route)
  }
  const initial = dual ? 'moonlight' : 'day'
  await theme(initial)
  await check()
  await page.evaluate(() => (location.hash = '#atlas/1'))
  await page.waitForFunction(() => document.querySelector('#mode').textContent === 'Connections')
  await theme(initial)
  await check()
  await page.keyboard.press('4')
  await page.keyboard.press('k')
  assert.equal(await page.locator('#mode').innerText(), 'Flow')
  await page.keyboard.press('p')
  await page.setViewportSize({ width: 320, height: 640 })
  await check()
  await page.keyboard.press('f')
  assert.ok(await page.locator('#zoom').isVisible())
  const title = await page.locator('#shot').getAttribute('alt')
  await page.keyboard.press('m')
  await theme('day')
  if (dual) {
    await page.locator('#zoom-theme').click()
    await theme('moonlight')
    assert.ok(await page.locator('#zoom').isVisible())
    assert.equal(await page.locator('#zoom img').getAttribute('alt'), title)
    assert.equal(await page.locator('#phone').getAttribute('aria-pressed'), 'true')
    assert.ok(
      await page.evaluate(
        () => document.querySelector('#zoom img').src === document.querySelector('#shot').src,
      ),
    )
    await check()
  }
  await page.keyboard.press('Escape')
  await page.locator('#how').click()
  assert.ok(await page.locator('#start').isVisible())
  await theme(initial)
  await check()
  await page.keyboard.press('Escape')
  if (dual) {
    await page.locator('#day').click()
    await theme('day')
    assert.equal(await page.locator('#shot').getAttribute('alt'), title)
    assert.equal(await page.locator('#phone').getAttribute('aria-pressed'), 'true')
    await check()
  }
  const widths = [320, 375, 768, 900, 1050, 1280, 1600]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 820 })
    await page.keyboard.press('1')
    for (const appearance of dual ? ['moonlight', 'day'] : ['day']) {
      if (dual) await page.locator('#' + appearance).click()
      await theme(appearance)
      for (const phone of [false, true]) {
        await page.locator(phone ? '#phone' : '#wide').click()
        const shots = new Set()
        for (let i = 0; i < 12; i++) {
          const { content, w, h, description, matching } = await page
            .locator('#shot')
            .evaluate(async (img, palette) => {
              await img.decode()
              return {
                content: document.body.scrollWidth,
                w: img.naturalWidth,
                h: img.naturalHeight,
                description: img.alt,
                matching: Object.values(images[palette]).includes(img.src),
              }
            }, appearance)
          assert.ok(matching)
          assert.ok(content <= width + 1, `Overflow at ${width}px on image ${i + 1}`)
          assert.deepEqual([w, h], phone ? [390, 844] : [1440, 960])
          assert.ok(description)
          if (i === 3) {
            await theme(appearance)
            const title = page.locator('#mode')
            assert.equal(await title.innerText(), 'Connections')
            assert.ok(
              await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
              `Connections title overflow at ${width}px`,
            )
          }
          const detail = page.locator('#tasks [aria-pressed="true"] small')
          if (phone) {
            assert.equal(await detail.locator('kbd').count(), 0)
            if (i === 1) assert.match(await detail.innerText(), /Flag for Inbox/)
            if (i === 2) assert.match(await detail.innerText(), /Practice/)
            if (i === 4) assert.match(await detail.innerText(), /Mind map/)
            if (i === 5) assert.match(await detail.innerText(), /Add sample structure note/)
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
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline gallery checked across',
    widths.length,
    'widths,',
    dual ? 48 : 24,
    'screenshots, keyboard navigation and',
    scans,
    'automated accessibility scans.',
  )
} finally {
  await browser.close()
}
