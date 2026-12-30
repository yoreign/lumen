import type { Highlight, Source } from './types'

// Offsets index the original document. Whitespace in a saved quote can differ
// from that text, so retain both endpoints and any scroll hint verbatim.
export function fromHighlight(h: Highlight): Source {
  const { id, color: _color, hidden: _hidden, ...source } = h
  return { ...source, highlightId: id }
}

// Edits and publication need exact equality, including optional fields.
// Passage matching below also accepts older, incomplete locators.
export function sameSource(a?: Source, b?: Source) {
  return (
    a === b ||
    Boolean(
      a &&
      b &&
      a.bookId === b.bookId &&
      a.page === b.page &&
      a.fraction === b.fraction &&
      a.quote === b.quote &&
      a.start === b.start &&
      a.end === b.end &&
      a.highlightId === b.highlightId &&
      a.entryId === b.entryId,
    )
  )
}

// A margin comment and its highlight share one row only when their
// saved locations agree. A second comment on an older mark is its own row.
export function takeHighlight(marks: Map<string, Highlight>, source: Source) {
  const mark = source.highlightId ? marks.get(source.highlightId) : undefined
  if (!mark || !samePassage(fromHighlight(mark), source)) return
  marks.delete(mark.id)
  return mark
}

export function samePassage(a?: Source, b?: Source) {
  if (!a || !b || a.bookId !== b.bookId || a.page !== b.page || a.quote !== b.quote) return false
  if (a.entryId && b.entryId && a.entryId !== b.entryId) return false
  if (!a.quote) return a.entryId === b.entryId && a.start === b.start && a.fraction === b.fraction

  // The same saved mark can be missing an offset in an older citation.
  // Conflicting IDs or known coordinates must never merge two occurrences.
  if (a.highlightId && b.highlightId)
    return (
      a.highlightId === b.highlightId &&
      (a.start == null || b.start == null || a.start === b.start) &&
      (a.end == null || b.end == null || a.end === b.end)
    )

  if (a.start !== b.start || a.end !== b.end) return false
  // Keep legacy unmarked pins reusable. A fresh selection can stand in for
  // a saved mark only when its complete span matches, even after reflow.
  if (!a.highlightId && !b.highlightId && a.entryId === b.entryId) return true
  return a.start != null && a.end != null && a.end > a.start
}
