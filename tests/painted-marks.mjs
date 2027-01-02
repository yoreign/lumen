import { chromium, firefox, webkit } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { pdfFixture, epubFixture } from './reader/fixtures.ts'
const engine = process.env.LUMEN_BROWSER || 'chromium'
const server = spawn(process.execPath, [
  'serve.mjs',
  '--dir',
  process.argv[2] || 'dist',
  '--port',
  '4196',
])
await once(server.stdout, 'data')
const browser = await { chromium, firefox, webkit }[engine].launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const dir = '.cache/proof-' + engine
mkdirSync(dir, { recursive: true })
const all = []
try {
  console.log(engine, browser.version())
  for (const theme of ['day', 'moonlight'])
    for (const media of ['epub', 'pdf']) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        reducedMotion: 'reduce',
      })
      const p = await context.newPage()
      p.setDefaultTimeout(30000)
      const btn = (name) => p.getByRole('button', { name, exact: true })
      const key = async (...keys) => {
        for (const k of keys) await p.keyboard.press(k)
      }
      const ready = () =>
        p.waitForFunction(() => !!document.querySelector('.reader-select:not(:disabled)'))
      const marks = p.getByRole('group', { name: 'Passage actions' })
      const url = 'http://127.0.0.1:4196/?theme=' + theme + '#library'
      const [first, gap, last] =
        media === 'pdf' ? ['First', 'page', 'text.'] : ['Stars', 'visible', 'dusk.']
      async function word(w, select = false) {
        return await p.locator('.reader-body').evaluate(
          (b, { w, select }) => {
            const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT)
            for (let n = walk.nextNode(); n; n = walk.nextNode()) {
              const i = n.textContent.indexOf(w)
              if (i < 0) continue
              const r = new Range()
              r.setStart(n, i)
              r.setEnd(n, i + w.length)
              if (select) window.getSelection().setBaseAndExtent(n, i, n, i + w.length)
              const { x, y, width, height } = r.getBoundingClientRect()
              return { x, y, width, height }
            }
            throw Error('Missing ' + w)
          },
          { w, select },
        )
      }
      async function settle() {
        await p.mouse.move(2, 2)
        await p.evaluate(async () => {
          await document.fonts.ready
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
          )
        })
      }
      await p.goto(url)
      await btn('Import book').click()
      await p
        .getByLabel('Import book file')
        .setInputFiles(media === 'pdf' ? pdfFixture() : epubFixture())
      await ready()
      await settle()
      const view = await p.locator('.reader').getAttribute('data-theme')
      const rects = await Promise.all([first, gap, last].map((w) => word(w)))
      const clip = {
        x: Math.floor(rects[0].x) - 6,
        y: Math.floor(rects[0].y) - 8,
        width: Math.ceil(rects[2].x + rects[2].width - rects[0].x) + 14,
        height: Math.ceil(rects[0].height) + 24,
      }
      const capture = async (name) =>
        (
          await p.screenshot({
            clip,
            animations: 'disabled',
            path: dir + '/' + media + '-' + theme + '-' + name + '.png',
          })
        ).toString('base64')
      const before = await capture('initial')
      await word(first, true)
      await marks.waitFor()
      await btn('Join passages').click()
      await word(last, true)
      await marks.waitFor()
      let active = true
      for (const style of ['highlight', 'underline'])
        for (const color of ['yellow', 'green', 'red', 'blue']) {
          if (!active) {
            const { x, y, width, height } = await word(first)
            await p.mouse.click(x + width / 2, y + height / 2)
            await marks.waitFor()
          }
          await btn('Highlight in ' + color).click()
          await key(style === 'underline' ? 'u' : 'Shift+h')
          const highlight = 'reader-' + (style === 'underline' ? 'underline-' : '') + color
          await p.waitForFunction((k) => CSS.highlights.get(k)?.size === 2, highlight)
          await key('Escape')
          await marks.waitFor({ state: 'hidden' })
          active = false
          await settle()
          const after = await capture(style + '-' + color)
          const results = await p.evaluate(
            async ({ before, after, clip, rects, color }) => {
              async function decode(s) {
                const bytes = Uint8Array.from(atob(s), (x) => x.charCodeAt(0))
                const img = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
                const cv = document.createElement('canvas')
                cv.width = img.width
                cv.height = img.height
                const ctx = cv.getContext('2d')
                ctx.drawImage(img, 0, 0)
                return ctx.getImageData(0, 0, img.width, img.height)
              }
              const base = await decode(before)
              const frame = await decode(after)
              const rgb = (r, g, b) =>
                color === 'yellow'
                  ? r - b > 24 && g - b > 14
                  : color === 'red'
                    ? r - g > 24 && r - b > 22
                    : color === 'blue'
                      ? b - r > 20 && b - g > 12
                      : g - r > 18 && g - b > 10
              return rects.map((rect) => {
                let pixels = 0,
                  changed = 0
                const cols = new Set(),
                  rows = new Set()
                for (let y = 0; y < frame.height; y++)
                  for (let x = 0; x < frame.width; x++) {
                    if (x + clip.x < rect.x + 2 || x + clip.x > rect.x + rect.width - 2) continue
                    const i = (y * frame.width + x) * 4
                    const [r, g, b] = frame.data.slice(i, i + 3)
                    if (
                      Math.max(
                        Math.abs(base.data[i] - r),
                        Math.abs(base.data[i + 1] - g),
                        Math.abs(base.data[i + 2] - b),
                      ) <= 10
                    )
                      continue
                    changed++
                    if (rgb(r, g, b)) {
                      pixels++
                      cols.add(x)
                      rows.add(y)
                    }
                  }
                return {
                  pixels,
                  cols: cols.size,
                  rows: rows.size,
                  width: Math.round(rect.width),
                  changed,
                }
              })
            },
            { before, after, clip, rects, color },
          )
          const filled = style === 'highlight'
          const valid =
            results[1].changed <= 2 &&
            [results[0], results[2]].every(
              (x) => x.cols >= x.width * 0.35 && (filled ? x.rows >= 8 : x.rows >= 1 && x.rows <= 7),
            )
          all.push(valid)
          console.log(valid ? 'PASS' : 'FAIL', media, theme, view, style, color, JSON.stringify(results))
        }
      await context.close()
    }
} finally {
  console.log(engine, all.filter(Boolean).length, 'of', all.length, 'fully rendered cases')
  await browser.close()
  server.kill()
}
if (all.length !== 32 || all.some((x) => !x)) process.exitCode = 1
