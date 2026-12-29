import type { Highlight as SavedHighlight, Source } from '../types'

export const colors = ['yellow', 'mint', 'rose'] as const
export type MarkColor = (typeof colors)[number]
export type Passage = Pick<Source, 'quote' | 'start' | 'end' | 'fraction' | 'highlightId'> &
  Partial<Pick<SavedHighlight, 'id'>>

const insertedBreaks = new WeakSet<Text>()
export function appendBlockBreak(parent: Node) {
  const text = document.createTextNode('\n')
  insertedBreaks.add(text)
  parent.appendChild(text)
}

export function selectedText(root: HTMLElement, viewport: HTMLElement) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) return
  const rect = range.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  if (
    rect.top >= bounds.bottom ||
    rect.bottom <= bounds.top ||
    rect.left >= bounds.right ||
    rect.right <= bounds.left
  )
    return
  const quote = selection.toString().replace(/\s+/g, ' ').trim()
  if (!quote) return
  const prefix = document.createRange()
  prefix.selectNodeContents(root)
  prefix.setEnd(range.startContainer, range.startOffset)
  // Store offsets in the raw text, not the whitespace-normalized citation.
  const start = prefix.toString().length
  return { quote, start, end: start + range.toString().length, rect }
}

export function* textMatches(text: string, query: string, offset = 0) {
  const terms = query
    .trim()
    .split(/\s+/)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!terms[0]) return
  // Adjacent PDF text spans can represent a wrapped line without an actual space.
  const pattern = new RegExp(terms.join('\\s*'), 'giu')
  pattern.lastIndex = offset
  for (const match of text.matchAll(pattern))
    yield { start: match.index, end: match.index + match[0].length }
}

export function findText(text: string, query: string, max = 200) {
  const found: { start: number; end: number }[] = []
  for (const match of textMatches(text, query)) {
    found.push(match)
    if (found.length >= max) break
  }
  return found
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

export function textIndex(root: HTMLElement) {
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
  function locate(passage: Passage) {
    const found = resolve(passage)
    return found && rangeAt(found.start, found.end)
  }
  function hitTest(marks: SavedHighlight[], x: number, y: number) {
    return marks.find((mark) => {
      const rects = locate(mark)?.getClientRects()
      return (
        rects &&
        Array.from(rects).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      )
    })
  }
  return { locate, verified, rangeAt, hitTest, text }
}

export type TextIndex = ReturnType<typeof textIndex>

/** Highlight without wrapping, splitting or otherwise mutating a PDF text layer. */
export function paintRanges(
  index: TextIndex,
  marks: SavedHighlight[],
  search: string,
  hidden: Set<string>,
  focus?: Passage,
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
    const color = colors.find((color) => color === mark.color) || 'yellow'
    add(hidden.has(mark.id) ? 'mask' : color, index.locate(mark))
  }
  for (const match of findText(index.text, search)) add('search', index.rangeAt(match.start, match.end))
  if (focus) add('target', index.locate(focus))
  for (const [name, highlight] of groups) {
    if (name === 'reader-mask') highlight.priority = 10
    CSS.highlights.set(name, highlight)
  }
  return () => {
    for (const name of groups.keys()) CSS.highlights.delete(name)
  }
}
