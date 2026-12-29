import type { TextIndex } from './text'

type Span = { start: number; end: number }
const sentences =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'sentence' })
    : undefined

// Keep short paragraphs intact. Prefer sentence breaks in long paragraphs,
// with word boundaries for run-on prose or languages without sentence spacing.
export function splitPassage(text: string, limit: number, offset = 0): Span[] {
  limit = Math.max(2, Math.floor(limit) || 180)
  if (text.length <= limit) return [{ start: offset, end: offset + text.length }]
  const parts: Span[] = []
  function split(start: number, end: number) {
    while (start < end) {
      let next = Math.min(end, start + limit)
      if (next < end) {
        const space = text.slice(start, next).search(/\s+\S*$/u)
        if (space > limit / 2) next = start + space
        else if (/[\uD800-\uDBFF]/.test(text[next - 1])) next--
      }
      const segment = text.slice(start, next)
      const first = segment.search(/\S/u)
      if (first >= 0)
        parts.push({ start: offset + start + first, end: offset + start + segment.trimEnd().length })
      start = next
    }
  }
  if (sentences && text.length <= 65_536) {
    for (const { segment, index } of sentences.segment(text)) split(index, index + segment.length)
  } else split(0, text.length)
  return parts
}

/** Group offsets in the same raw text stream used for saved highlights. An
 * inline emphasis or link can split a sentence across many DOM text nodes. */
function passages(root: HTMLElement, index: TextIndex, height: number) {
  const blocks: Span[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const pdf = root.classList.contains('textLayer')
  const gaps = index.breaks && new Set(index.breaks)
  let previous: string | Element | undefined
  let offset = 0
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    const start = offset
    offset += text.length
    const parent = text.parentElement
    if (!parent || !text.data.trim()) continue
    const block = pdf
      ? parent.style.top || parent
      : parent.closest('p, h1, h2, h3, h4, h5, h6, li, pre, figcaption, blockquote, td, th, div') ||
        parent
    if (previous === block && !gaps?.has(start)) blocks[blocks.length - 1].end = offset
    else blocks.push({ start, end: offset })
    previous = block
  }
  if (pdf) return blocks
  const style = getComputedStyle(root)
  const columns = root.clientWidth / parseFloat(style.fontSize)
  const lines = height / parseFloat(style.lineHeight)
  const limit = Math.min(420, Math.max(48, Math.floor(columns * lines * 0.8) || 180))
  return blocks.flatMap(({ start, end }) => splitPassage(index.text.slice(start, end), limit, start))
}

export interface PassageCursor {
  root: HTMLElement
  ranges: Span[]
  anchor: number
  current: number
}

export type PassageMove = 1 | -1 | { x: number; y: number }

export function showPassage(box: HTMLElement, index: TextIndex, cursor: PassageCursor) {
  const { start, end } = cursor.ranges[cursor.current]
  const rect = index.rangeAt(start, end)?.getBoundingClientRect()
  if (!rect) return
  const bounds = box.getBoundingClientRect()
  if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
    const space = Math.max(0, Math.min(48, (box.clientHeight - rect.height) / 2))
    box.scrollTop += rect.top - bounds.top - space
  }
  if (rect.left < bounds.left || rect.right > bounds.right)
    box.scrollLeft += rect.left - bounds.left - 12
}

// A caret identifies the paragraph even when it wraps an inline link or a
// PDF splits a line across spans. Check the actual ink area too, so a tap in
// the margin never substitutes text from a nearby paragraph.
function tappedPassage(root: HTMLElement, index: TextIndex, ranges: Span[], x: number, y: number) {
  const position = document.caretPositionFromPoint?.(x, y)
  const fallback = position ? undefined : document.caretRangeFromPoint?.(x, y)
  const node = position?.offsetNode ?? fallback?.startContainer
  const offset = position?.offset ?? fallback?.startOffset
  if (!node || offset == null || !root.contains(node)) return
  const rangeAt = (i: number) => index.rangeAt(ranges[i].start, ranges[i].end)
  // Both PDF and EPUB passage lists follow DOM order, even in columns.
  let low = 0,
    high = ranges.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    const range = rangeAt(mid)
    if (!range) return
    if (range.comparePoint(node, offset) > 0) low = mid + 1
    else high = mid
  }
  // A caret on a line break can belong to either adjacent span.
  for (const i of [low, low - 1, low + 1]) {
    if (!ranges[i]) continue
    const rects = rangeAt(i)?.getClientRects()
    if (!rects) continue
    for (const rect of rects) {
      if (x >= rect.left - 3 && x <= rect.right + 3 && y >= rect.top - 4 && y <= rect.bottom + 4)
        return i
    }
  }
}

export function movePassage(
  root: HTMLElement,
  index: TextIndex,
  box: HTMLElement,
  direction: PassageMove,
  extend: boolean,
  cursor?: PassageCursor,
): PassageCursor | undefined {
  const selection = window.getSelection()
  const prior = cursor?.root === root ? cursor : undefined
  const ranges = prior?.ranges ?? passages(root, index, box.clientHeight)
  if (!selection || !ranges.length) return
  const bounds = box.getBoundingClientRect()
  function rectAt(i: number) {
    const { start, end } = ranges[i]
    return index.rangeAt(start, end)?.getBoundingClientRect()
  }
  function visible() {
    // Binary search in reflowable text avoids measuring every paragraph before
    // the cursor in a long chapter. PDF text order can jump between columns.
    let low = 0
    let high = ranges.length
    if (!root.classList.contains('textLayer')) {
      while (high - low > 8) {
        const mid = Math.floor((low + high) / 2)
        const rect = rectAt(mid)
        if (rect && rect.bottom <= bounds.top + 6) low = mid + 1
        else high = mid
      }
    }
    for (let i = low; i < ranges.length; i++) {
      const rect = rectAt(i)
      if (rect?.height && rect.bottom > bounds.top + 6) return i
    }
    return ranges.length - 1
  }
  const current =
    typeof direction === 'object'
      ? tappedPassage(root, index, ranges, direction.x, direction.y)
      : prior
        ? Math.max(0, Math.min(ranges.length - 1, prior.current + direction))
        : visible()
  if (current == null) return prior
  const anchor = prior && extend ? prior.anchor : current
  const first = ranges[Math.min(anchor, current)]
  const last = ranges[Math.max(anchor, current)]
  const range = index.rangeAt(first.start, last.end)
  if (!range) return
  box.focus({ preventScroll: true })
  selection.removeAllRanges()
  selection.addRange(range)
  const next = { root, ranges, current, anchor }
  showPassage(box, index, next)
  return next
}
