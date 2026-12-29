import type { TextContent } from 'pdfjs-dist/types/src/display/api'

// Keep column boundaries out of the text layer. Saved ranges count every
// UTF-16 unit in PDF.js order, including synthetic spaces across a gutter.
export const layerBreaks = new WeakMap<HTMLElement, readonly number[]>()

export function pdfColumns() {
  const breaks: number[] = []
  let offset = 0
  let line: { left: number; right: number; baseline: number; size: number } | undefined

  // The layer arrives in chunks, while search receives the whole page.
  // Both use the same unscaled geometry and keep the source reading order.
  function append(items: TextContent['items']) {
    for (const item of items) {
      if (!('str' in item)) continue
      const start = offset
      offset += item.str.length
      if (!item.str.trim()) continue
      const [a, b, , , left, baseline] = item.transform
      const right = left + item.width
      const size = item.height
      if (
        item.dir === 'ttb' ||
        !(a > 0) ||
        Math.abs(b) > 0.01 * a ||
        !(right > left) ||
        !(size > 0) ||
        !Number.isFinite(left + right + baseline + size)
      ) {
        line = undefined
        continue
      }
      if (line) {
        // Compare against the whole preceding line, not just its last word.
        // An ordinary wrap overlaps it. A column jump can go either way.
        const em = Math.max(size, line.size)
        const gap = Math.max(left - line.right, line.left - right)
        if (gap > 1.5 * em) breaks.push(start)
        else if (Math.abs(baseline - line.baseline) < 0.3 * em) {
          line.left = Math.min(line.left, left)
          line.right = Math.max(line.right, right)
          line.size = em
          continue
        }
      }
      line = { left, right, baseline, size }
    }
  }
  return { append, breaks }
}
