import { markColor } from '../marks'
import { findText } from './findText'
export { findText, textMatches } from './findText'
import type { Highlight as SavedHighlight, Source } from '../types'
import { pageMatches } from './pageText'
import { layerBreaks } from './pdfColumns'

export type Passage = Pick<Source, 'quote' | 'start' | 'end' | 'fraction' | 'highlightId' | 'parts'> &
  Partial<Pick<SavedHighlight, 'id'>>

const insertedBreaks = new WeakSet<Text>()
export function appendBlockBreak(parent: Node) {
  const text = document.createTextNode('\n')
  insertedBreaks.add(text)
  parent.appendChild(text)
}

function intersects(rect: DOMRect, bounds: DOMRect) {
  return (
    rect.top < bounds.bottom &&
    rect.bottom > bounds.top &&
    rect.left < bounds.right &&
    rect.right > bounds.left
  )
}

export function selectedText(root: HTMLElement, viewport: HTMLElement) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return
  const rect = range.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  if (!intersects(rect, bounds)) return
  const quote = selection.toString().replace(/\s+/g, ' ').trim()
  if (!quote) return
  const prefix = document.createRange()
  prefix.selectNodeContents(root)
  prefix.setEnd(range.startContainer, range.startOffset)
  // Store offsets in the raw text, not the whitespace-normalized citation.
  const start = prefix.toString().length
  return { quote, start, end: start + range.toString().length, rect }
}

// The stored offsets count DOM characters. Browser selection may include
// visual whitespace between PDF spans which is absent from the DOM stream.
export function verifiedSpan(
  text: string,
  { quote, start, end }: Passage,
  oldOffset?: (offset: number, end?: boolean) => number,
) {
  if (
    start == null ||
    end == null ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > text.length
  )
    return
  const compact = quote.replace(/\s/g, '')
  if (!compact) return
  const matches = (a: number, b: number) =>
    b <= text.length && text.slice(a, b).replace(/\s/g, '') === compact
  if (matches(start, end)) return { start, end }
  if (oldOffset) {
    const a = oldOffset(start)
    const b = oldOffset(end, true)
    if (matches(a, b)) return { start: a, end: b }
  }
}

// A search result can be approximate. A citation must identify one occurrence.
// Only early, positionless quotes can fall back to a unique verbatim match.
// A PDF transcription can duplicate native text elsewhere on a mixed page,
// even when the learner transcribed the whole page and no fraction was saved.
export function citationResolver(
  text: string,
  verified: (passage: Passage) => ReturnType<typeof verifiedSpan>,
  pdf: boolean,
) {
  const legacy = new Map<string, ReturnType<typeof verifiedSpan>>()
  return (passage: Passage) => {
    if (passage.start != null || passage.end != null) return verified(passage)
    if (passage.fraction != null || (pdf && !passage.highlightId && !passage.id)) return
    const quote = passage.quote.trim()
    if (!quote) return
    if (!legacy.has(quote)) {
      const start = text.indexOf(quote)
      const unique = start >= 0 && text.indexOf(quote, start + 1) === -1
      legacy.set(quote, unique ? { start, end: start + quote.length } : undefined)
    }
    return legacy.get(quote)
  }
}

export function textIndex(root: HTMLElement, page: number) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: { node: Text; start: number; end: number }[] = []
  const breaks: number[] = []
  let text = ''
  for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
    if (!node.length) continue
    if (insertedBreaks.has(node)) breaks.push(text.length)
    nodes.push({ node, start: text.length, end: text.length + node.length })
    text += node.data
  }
  // Earlier EPUB citations count only the book's own characters.
  function fromOldOffset(offset: number, end = false) {
    for (const at of breaks) {
      if (at > offset || (end && at === offset)) break
      offset++
    }
    return offset
  }
  function nodeAt(offset: number) {
    let lo = 0,
      hi = nodes.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (nodes[mid].end <= offset) lo = mid + 1
      else hi = mid
    }
    return nodes[lo]
  }
  function rangeAt(start: number, end: number) {
    if (start < 0 || start >= end || end > text.length) return
    const from = nodeAt(start)
    const to = nodeAt(end - 1)
    if (!from || !to) return
    const range = document.createRange()
    range.setStart(from.node, start - from.start)
    range.setEnd(to.node, end - to.start)
    return range
  }
  const verified = (passage: Passage) =>
    verifiedSpan(text, passage, breaks.length ? fromOldOffset : undefined)
  const resolve = citationResolver(text, verified, root.classList.contains('textLayer'))
  // Always verify each literal range against this page's text. Never
  // resolve a joined quotation as one continuous range across the gap.
  function ranges(passage: Passage) {
    const result: Range[] = []
    for (const part of passage.parts ?? [passage]) {
      if ('page' in part && part.page !== page) continue
      const found = resolve(part)
      const range = found && rangeAt(found.start, found.end)
      if (range) result.push(range)
    }
    return result
  }
  function locate(passage: Passage) {
    return ranges(passage)[0]
  }
  function visibleRect(passage: Passage, viewport: HTMLElement, previous: DOMRect) {
    const bounds = viewport.getBoundingClientRect()
    let closest: DOMRect | undefined
    const visible: DOMRect[] = []
    for (const range of ranges(passage)) {
      const rect = range.getBoundingClientRect()
      if (!intersects(rect, bounds)) continue
      visible.push(rect)
      if (!closest || Math.abs(rect.top - previous.top) < Math.abs(closest.top - previous.top))
        closest = rect
    }
    // Position the desktop toolbar outside the entire group whenever it
    // fits. For a long stretch of text, stay near the tapped excerpt.
    if (visible.length > 1) {
      const top = Math.min(...visible.map((r) => r.top))
      const bottom = Math.max(...visible.map((r) => r.bottom))
      if (top - bounds.top >= 144 || bounds.bottom - bottom >= 144) {
        const left = Math.min(...visible.map((r) => r.left))
        return new DOMRect(left, top, Math.max(...visible.map((r) => r.right)) - left, bottom - top)
      }
    }
    return closest
  }
  function hitTest(marks: SavedHighlight[], x: number, y: number) {
    for (const mark of marks) {
      for (const range of ranges(mark)) {
        for (const rect of range.getClientRects()) {
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)
            return { mark, rect }
        }
      }
    }
  }
  return {
    page,
    ranges,
    locate,
    verified,
    rangeAt,
    hitTest,
    visibleRect,
    text,
    breaks: layerBreaks.get(root),
  }
}

export type TextIndex = ReturnType<typeof textIndex>

/** Highlight without wrapping, splitting or otherwise mutating a PDF text layer. */
export function paintRanges(
  index: TextIndex,
  marks: SavedHighlight[],
  search: string,
  hidden: Set<string>,
  focus?: Passage,
  held: Source[] = [],
  selected?: Source,
) {
  if (!('highlights' in CSS) || typeof Highlight !== 'function') return
  const groups = new Map<string, Highlight>()
  function add(name: string, range: Range | undefined) {
    if (!range) return
    const key = 'reader-' + name
    if (!groups.has(key)) groups.set(key, new Highlight())
    groups.get(key)!.add(range)
  }
  for (const mark of marks) {
    const color = markColor(mark.color)
    const name = mark.style === 'underline' ? 'underline-' + color : color
    for (const range of index.ranges(mark)) add(hidden.has(mark.id) ? 'mask' : name, range)
  }
  const hits = index.breaks ? pageMatches(index, search) : findText(index.text, search)
  let count = 0
  for (const match of hits) {
    add('search', index.rangeAt(match.start, match.end))
    if (++count >= 200) break
  }
  if (focus) for (const range of index.ranges(focus)) add('target', range)
  if (!hidden.size) {
    for (const part of held) for (const range of index.ranges(part)) add('held', range)
    if (selected?.parts) for (const range of index.ranges(selected)) add('joined', range)
  }
  for (const [name, highlight] of groups) {
    if (name === 'reader-mask') highlight.priority = 10
    CSS.highlights.set(name, highlight)
  }
  return () => {
    for (const name of groups.keys()) CSS.highlights.delete(name)
  }
}
