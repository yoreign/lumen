// Run after building. LUMEN_BROWSER=webkit node tests/painted-marks.mjs [dist]
// Registered CSS ranges alone do not prove that the browser drew the mark.
// Compare screenshots of the same synthetic text, including one unmarked word.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from '@playwright/test'
import { serve } from './local-server.mjs'
import { epubFixture, pdfFixture } from './reader/fixtures.ts'

const name = process.env.LUMEN_BROWSER || 'chromium'
const engine = { chromium, firefox, webkit }[name]
assert(engine?.launch, 'Choose chromium, firefox or webkit')
const executablePath =
  engine === chromium
    ? process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
      (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
    : undefined

function word(page, text, select = false) {
  return page.locator('.reader-body').evaluate(
    (body, { text, select }) => {
      const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const start = n.textContent.indexOf(text)
        if (start < 0) continue
        const range = new Range()
        range.setStart(n, start)
        range.setEnd(n, start + text.length)
        if (select) window.getSelection().setBaseAndExtent(n, start, n, start + text.length)
        const { x, y, width, height } = range.getBoundingClientRect()
        return { x, y, width, height }
      }
      throw Error('Missing fixture text ' + text)
    },
    { text, select },
  )
}

// Decode in a detached canvas. Compare within one engine, so the checks
// tolerate differences in fonts, antialiasing, line heights and PDF scaling.
async function compare({ before, after, clip, rects, color }) {
  async function decode(s) {
    const bytes = Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
    const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    img.close()
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  }
  const base = await decode(before)
  const frame = await decode(after)
  function matches(r, g, b) {
    if (color === 'yellow') return r - b > 24 && g - b > 14
    if (color === 'red') return r - g > 24 && r - b > 22
    if (color === 'blue') return b - r > 20 && b - g > 12
    return g - r > 18 && g - b > 10
  }
  return rects.map((rect) => {
    let changed = 0
    const cols = new Set()
    const rows = new Set()
    // Ignore two pixels at either edge of the word to avoid adjacent glyphs.
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        if (x + clip.x < rect.x + 2 || x + clip.x > rect.x + rect.width - 2) continue
        const i = (y * frame.width + x) * 4
        const rgb = frame.data.subarray(i, i + 3)
        if (!rgb.some((value, offset) => Math.abs(value - base.data[i + offset]) > 10)) continue
        changed++
        if (matches(...rgb)) {
          cols.add(x)
          rows.add(y)
        }
      }
    }
    return { cols: cols.size, rows: rows.size, width: rect.width, changed }
  })
}

async function check(page, origin, theme, media) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const actions = page.getByRole('group', { name: 'Passage actions' })
  const words = media === 'pdf' ? ['First', 'page', 'text.'] : ['Stars', 'visible', 'dusk.']
  await page.goto(origin + '?theme=' + theme + '#library')
  await button('Import book').click()
  await page.getByLabel('Import book file').setInputFiles(media === 'pdf' ? pdfFixture() : epubFixture())
  await page.waitForFunction(() => !!document.querySelector('.reader-select:not(:disabled)'))
  await page.evaluate(() => document.fonts.ready)
  assert.equal(
    await page.locator('.reader').getAttribute('data-theme'),
    theme === 'day' ? 'paper' : 'night',
  )
  const rects = await Promise.all(words.map((text) => word(page, text)))
  const [first, , last] = rects
  const clip = {
    x: Math.floor(first.x) - 6,
    y: Math.floor(first.y) - 8,
    width: Math.ceil(last.x + last.width - first.x) + 14,
    height: Math.ceil(first.height) + 24,
  }
  async function capture() {
    await page.mouse.move(2, 2)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    return (await page.screenshot({ clip, animations: 'disabled' })).toString('base64')
  }
  const before = await capture()
  await word(page, words[0], true)
  await button('Join passages').click()
  await word(page, words[2], true)
  await actions.waitFor()
  for (const style of ['highlight', 'underline']) {
    for (const color of ['yellow', 'green', 'red', 'blue']) {
      if (!(await actions.isVisible())) {
        await page.mouse.click(first.x + first.width / 2, first.y + first.height / 2)
      }
      await button('Highlight in ' + color).click()
      await page.keyboard.press(style === 'underline' ? 'u' : 'Shift+h')
      const key = 'reader-' + (style === 'underline' ? 'underline-' : '') + color
      await page.waitForFunction((k) => CSS.highlights.get(k)?.size === 2, key)
      await page.keyboard.press('Escape')
      await actions.waitFor({ state: 'hidden' })
      const after = await capture()
      const [a, gap, b] = await page.evaluate(compare, { before, after, clip, rects, color })
      const label = [name, media, theme, color, style].join(' ')
      assert(gap.changed <= 2, label + ' painted the omitted word')
      for (const { cols, rows, width } of [a, b]) {
        assert(cols >= width * 0.35, label + ' missing or wrong color')
        assert(style === 'highlight' ? rows >= 8 : rows >= 1 && rows <= 7, label + ' wrong thickness')
      }
    }
  }
  console.log(name, theme, media, 'all four fills and underlines passed with an unmarked gap')
}

const server = await serve(process.argv[2] || 'dist')
let browser
try {
  browser = await engine.launch({ executablePath })
  for (const theme of ['day', 'moonlight']) {
    for (const media of ['epub', 'pdf']) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      })
      await check(page, server.origin, theme, media)
      await page.close()
    }
  }
} finally {
  await browser?.close()
  await server.stop()
}
