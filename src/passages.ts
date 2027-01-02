import type { Book, Highlight, PassagePart, Source } from './types'

// Offsets index the original document. Whitespace in a saved quote can differ
// from that text, so retain both endpoints and any scroll hint verbatim.
export function fromHighlight(h: Highlight): Source {
  const { id, color: _color, style: _style, hidden: _hidden, ...source } = h
  return { ...source, highlightId: id }
}

export const maxParts = 32
export const joinedQuote = (parts: PassagePart[]) => parts.map((part) => part.quote).join(' … ')

function samePart(a: Source | PassagePart, b: PassagePart) {
  return a.page === b.page && a.start === b.start && a.end === b.end && a.quote === b.quote
}

export function sameParts(a: Pick<Source, 'parts'>, b: Pick<Source, 'parts'>) {
  if (a.parts === b.parts) return true
  if (!a.parts || a.parts.length !== b.parts?.length) return false
  return a.parts.every((part, i) => samePart(part, b.parts![i]))
}

export function extendsPassage(old: Source, next: Source) {
  const { parts } = next
  return (
    !!parts &&
    old.bookId === next.bookId &&
    validParts(next) &&
    (old.parts ?? [old]).every((part) => parts.some((p) => samePart(part, p)))
  )
}

export function validParts(s: Pick<Source, 'parts' | 'page' | 'start' | 'end' | 'quote'>) {
  const { parts } = s
  if (!parts) return true
  if (parts.length < 2 || parts.length > maxParts) return false
  const first = parts[0]
  return (
    first.page === s.page &&
    first.start === s.start &&
    first.end === s.end &&
    parts.every(({ page, start, end, quote }, i) => {
      const prior = parts[i - 1]
      return (
        Number.isSafeInteger(page) &&
        page > 0 &&
        Number.isSafeInteger(start) &&
        start >= 0 &&
        Number.isSafeInteger(end) &&
        end > start &&
        !!quote.trim() &&
        (!prior || page > prior.page || (page === prior.page && start >= prior.end))
      )
    }) &&
    s.quote === joinedQuote(parts)
  )
}

// Always build a quotation from explicit ranges. A printed ellipsis is
// ordinary source text, never a delimiter for reconstructing offsets.
export function joinPassages(selections: Source[]): Source | undefined {
  const bookId = selections[0]?.bookId
  if (!bookId || selections.length < 2) return
  const parts: PassagePart[] = []
  for (const selection of selections) {
    const { page, start, end, quote } = selection
    if (selection.bookId !== bookId || start == null || end == null) return
    if (selection.parts) parts.push(...selection.parts)
    else parts.push({ page, start, end, quote })
    if (parts.length > maxParts) return
  }
  parts.sort((a, b) => a.page - b.page || a.start - b.start)
  const source = { bookId, ...parts[0], parts, quote: joinedQuote(parts) }
  if (validParts(source)) return source
}

export function onPage(source: Source, page: number) {
  return source.page === page || !!source.parts?.some((part) => part.page === page)
}

// Report only the pages actually quoted. A range would imply that any
// intervening pages also belong to the entry.
export function passagePlace(
  source: Pick<Source, 'page' | 'parts'>,
  format?: Book['format'],
  mode: 'label' | 'short' | 'export' | 'export-short' = 'label',
) {
  const pages = source.parts ? [...new Set(source.parts.map((part) => part.page))] : [source.page]
  const label = format === 'epub' ? 'Section' : 'Page'
  const abbreviation = format === 'epub' ? '§' : 'p.'
  const unit = mode.endsWith('short')
    ? pages.length === 1
      ? abbreviation
      : format === 'epub'
        ? '§§'
        : 'pp.'
    : label + (pages.length > 1 ? 's' : '')
  const numbers =
    !mode.startsWith('export') && pages.length > 3
      ? pages.slice(0, 2).join(', ') + ' +' + (pages.length - 2)
      : pages.join(', ')
  return unit + ' ' + numbers
}

export function passageKey(s: Source, quote = s.quote.trim().replace(/\s+/g, ' ')) {
  if (s.start == null || s.end == null || s.start < 0 || s.end <= s.start || !quote) return
  return JSON.stringify([
    s.bookId,
    s.page,
    s.start,
    s.end,
    quote,
    s.parts?.map((part) => [part.page, part.start, part.end, part.quote]),
  ])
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
      sameParts(a, b) &&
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
  if (!sameParts(a, b)) return false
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
