import { useLayoutEffect, useMemo } from 'react'
import type { Book, Note } from '../types'
import type { TextIndex } from './text'
import type { PdfDestination } from './pdfLinks'

type Span = { start: number; end: number }
type Anchor = { range: Range; notes: Note[] }
export type NoteChoices = { notes: Note[]; point?: { x: number; y: number }; link?: PdfDestination }

// Quoted notes from early libraries may have no character offsets. Only
// accept the whole verbatim quote, once. Never guess from a prefix.
function uniqueQuote(text: string, quote: string): Span | undefined {
  const start = text.indexOf(quote)
  if (start >= 0 && text.indexOf(quote, start + 1) === -1) return { start, end: start + quote.length }
}

export function noteAnchors(
  index: Pick<TextIndex, 'text' | 'verified' | 'rangeAt'>,
  notes: Note[],
  format: Book['format'],
) {
  const anchors = new Map<string, Anchor>()
  const legacy = new Map<string, Span | undefined>()
  for (const note of notes) {
    const source = note.source
    if (!source?.quote.trim()) continue
    let span = index.verified(source)
    // PDF transcriptions, even of a whole page, have no native offsets.
    if (
      !span &&
      format === 'epub' &&
      source.start == null &&
      source.end == null &&
      source.fraction == null
    ) {
      const quote = source.quote.trim()
      if (!legacy.has(quote)) legacy.set(quote, uniqueQuote(index.text, quote))
      span = legacy.get(quote)
    }
    if (!span) continue
    const key = span.start + '-' + span.end
    const existing = anchors.get(key)
    if (existing) existing.notes.push(note)
    else {
      const range = index.rangeAt(span.start, span.end)
      if (range) anchors.set(key, { range, notes: [note] })
    }
  }
  return Array.from(anchors.values())
}

export function useNoteAnchors(
  index: TextIndex | undefined,
  notes: Note[],
  format: Book['format'],
  enabled: boolean,
) {
  const anchors = useMemo(() => {
    if (
      !index?.text ||
      !enabled ||
      !notes.length ||
      !('highlights' in CSS) ||
      typeof Highlight !== 'function'
    )
      return []
    return noteAnchors(index, notes, format)
  }, [index, notes, format, enabled])

  useLayoutEffect(() => {
    if (!anchors.length) return
    const marks = new Highlight()
    for (const { range } of anchors) marks.add(range)
    CSS.highlights.set('reader-note', marks)
    return () => {
      CSS.highlights.delete('reader-note')
    }
  }, [anchors])
  return anchors
}

// Check the caret first so even a page with hundreds of notes only requests
// layout for the passages under a tap. The rect check excludes nearby gaps.
export function notesAt(anchors: Anchor[], x: number, y: number) {
  if (!anchors.length) return []
  const caret = document.caretPositionFromPoint?.(x, y)
  const fallback = caret ? undefined : document.caretRangeFromPoint?.(x, y)
  const node = caret?.offsetNode ?? fallback?.startContainer
  const offset = caret?.offset ?? fallback?.startOffset
  const result: Note[] = []
  for (const { range, notes } of anchors) {
    if (node?.nodeType === Node.TEXT_NODE && offset != null && !range.isPointInRange(node, offset))
      continue
    for (const rect of range.getClientRects()) {
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        result.push(...notes)
        break
      }
    }
  }
  return result
}
