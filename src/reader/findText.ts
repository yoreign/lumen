// Search a disposable view. The book, citation and highlight always use the
// original UTF-16 units. General compatibility normalization would also turn
// x² into x2 and would lose distinctions in scientific notation.
const ligatures = ['ff', 'fi', 'fl', 'ffi', 'ffl', 'st', 'st']
const glyphs = /\u00ad+|[\ufb00-\ufb06]/g
const clusters =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined
const canonical = (s: string) => (clusters ? s.normalize('NFC') : s)
const expand = (glyph: string) => ligatures[glyph.charCodeAt(0) - 0xfb00] ?? ''
const readable = (s: string) => s.replace(glyphs, expand)

type Change = { index: number; length: number; width: number }

// Yield only changed source spans. An ordinary book in NFC can skip Unicode
// segmentation even when it contains typographic ligatures or soft hyphens.
function* changes(text: string, composed: string): Generator<Change> {
  if (text === composed || !clusters) {
    for (const match of text.matchAll(glyphs))
      yield { index: match.index, length: match[0].length, width: expand(match[0]).length }
    return
  }
  // Jump directly to a changed cluster. One decomposed word at the end
  // of a chapter should not require creating a segment object per letter.
  const segments = clusters.segment(text)
  for (let i = 0, j = 0; i < text.length;) {
    const c = text.charCodeAt(i)
    if (c === composed.charCodeAt(j) && c !== 0xad && (c < 0xfb00 || c > 0xfb06)) {
      i++
      j++
      continue
    }
    const { segment, index } = segments.containing(i)!
    const normalized = canonical(segment)
    yield { index, length: segment.length, width: readable(normalized).length }
    // A changed combining mark may follow an unchanged cluster prefix.
    j += normalized.length - (i - index)
    i = index + segment.length
  }
}

// Matches are visited in order. A single advancing cursor converts offsets
// without a per-character index, including when the caller stops at one hit.
function offsets(text: string, composed: string) {
  const stream = changes(text, composed)
  let change = stream.next().value
  let delta = 0
  return (at: number, end: boolean) => {
    while (change) {
      const start = change.index - delta
      // Skip a removed hyphen at the start of a hit, exclude one at the end.
      if (at < start || (end && at === start)) break
      // A hit inside a ligature selects that whole printed glyph.
      if (at < start + change.width) return change.index + (end ? change.length : 0)
      delta += change.length - change.width
      change = stream.next().value
    }
    return at + delta
  }
}

export function* textMatches(text: string, query: string, offset = 0) {
  const terms = readable(canonical(query))
    .trim()
    .split(/\s+/)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!terms[0]) return
  const raw = text.slice(offset)
  const composed = canonical(raw)
  const view = readable(composed)
  const locate = raw === view ? undefined : offsets(raw, composed)
  // Wrapped PDF text spans may contain no space in the DOM.
  const pattern = new RegExp(terms.join('\\s*'), 'giu')
  let last = 0
  for (const match of view.matchAll(pattern)) {
    const left = match.index
    const right = left + match[0].length
    const start = locate ? locate(left, false) : left
    if (start < last) continue
    const end = locate ? locate(right, true) : right
    yield { start: offset + start, end: offset + end }
    last = end
  }
}

export function findText(text: string, query: string, max = 200) {
  const found: { start: number; end: number }[] = []
  for (const match of textMatches(text, query)) {
    found.push(match)
    if (found.length >= max) break
  }
  return found
}
