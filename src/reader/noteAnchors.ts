import { useLayoutEffect, useMemo } from 'react'
import type { Book, Note } from '../types'
import { citationResolver, type TextIndex } from './text'
import type { PdfDestination } from './pdfLinks'

type Anchor = { range: Range; notes: Note[] }
export type NoteChoices = { notes: Note[]; point?: { x: number; y: number }; link?: PdfDestination }

export function noteAnchors(
  index: Pick<TextIndex, 'text' | 'verified' | 'rangeAt'>,
  notes: Note[],
  format: Book['format'],
  page?: number,
) {
  const anchors = new Map<string, Anchor>()
  const resolve = citationResolver(index.text, index.verified, format === 'pdf')
  for (const note of notes) {
    const source = note.source
    if (!source?.quote.trim()) continue
    for (const part of source.parts ?? [source]) {
      if (part.page !== (page ?? source.page)) continue
      const span = resolve(part)
      if (!span) continue
      const key = span.start + '-' + span.end
      const existing = anchors.get(key)
      if (existing) existing.notes.push(note)
      else {
        const range = index.rangeAt(span.start, span.end)
        if (range) anchors.set(key, { range, notes: [note] })
      }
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
    return noteAnchors(index, notes, format, index.page)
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
