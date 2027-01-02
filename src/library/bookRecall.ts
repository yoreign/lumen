import { sourcesOf } from '../zettel/references'
import { fromHighlight } from '../passages'
import { bookEntries, matches, type Entry } from '../reader/bookLog'
import { pendingAnswer } from '../recentNotes'
import type { Book, Library, Note, Source } from '../types'

export type RecallEntry = Extract<Entry, { kind: 'note' | 'highlight' }>

const words = (text: string) => text.replace(/\s+/g, ' ').trim()

function eligibility(data: Library) {
  const id = pendingAnswer(data)
  const hiddenSources = sourcesOf(id ? (data.notes.find((n) => n.id === id) ?? {}) : {})
  const reference = id && words(data.forecast?.active?.reference ?? '')
  return (source: Source, note?: Note) => {
    if (!source.quote.trim() && !note?.body.trim()) return
    if (!id) return 'available'
    if (note?.id === id) return 'withheld'
    // The check keeps its answer even after the note or citation changes.
    const excerpt = words(source.quote)
    if (
      reference &&
      (reference === excerpt ||
        source.parts?.some((part) => words(part.quote) === reference) ||
        (note && reference === words(note.body)))
    )
      return 'withheld'
    // A second copy can reveal the same answer even when its offsets differ.
    // Never group unrelated page notes just because both lack a quotation.
    for (const hidden of hiddenSources) {
      if (hidden.bookId !== source.bookId) continue
      if (hidden.parts || source.parts) {
        for (const a of hidden.parts ?? [hidden]) {
          for (const b of source.parts ?? [source]) {
            if (a.page !== b.page) continue
            if (a.start != null && a.end != null && a.start === b.start && a.end === b.end)
              return 'withheld'
            if (a.quote.trim() && words(a.quote) === words(b.quote)) return 'withheld'
          }
        }
      }
      if (hidden.page !== source.page) continue
      if (hidden.entryId && hidden.entryId === source.entryId) return 'withheld'
      const quote = words(hidden.quote)
      if (hidden.highlightId && hidden.highlightId === source.highlightId) return 'withheld'
      if (
        hidden.start != null &&
        hidden.end != null &&
        hidden.end > hidden.start &&
        hidden.start === source.start &&
        hidden.end === source.end
      )
        return 'withheld'
      if (quote && quote === excerpt) return 'withheld'
    }
    return 'available'
  }
}

/** Index the whole library once without sorting each book's reference note. */
export function recallBooks(data: Library): Set<string> {
  const live = new Set(data.books.map((book) => book.id))
  const ids = new Set<string>()
  const check = eligibility(data)
  for (const note of data.notes) {
    for (const s of sourcesOf(note))
      if (live.has(s.bookId) && !ids.has(s.bookId) && check(s, note) === 'available') ids.add(s.bookId)
  }
  for (const mark of data.highlights) {
    if (live.has(mark.bookId) && !ids.has(mark.bookId) && check(fromHighlight(mark)) === 'available')
      ids.add(mark.bookId)
  }
  return ids
}

export function recallEntries(book: Book, data: Library) {
  const items: RecallEntry[] = []
  if (!data.books.some((current) => current.id === book.id)) return { items, withheld: false }
  const check = eligibility(data)
  let withheld = false
  const rows = bookEntries({ ...book, bookmarks: [] }, { ...data, cards: [] })
  for (const row of rows) {
    if (row.kind !== 'note' && row.kind !== 'highlight') continue
    const state = check(row.source, row.kind === 'note' ? row.note : undefined)
    if (state === 'available') items.push(row)
    if (state === 'withheld') withheld = true
  }
  return { items, withheld }
}

export function filterRecall(items: RecallEntry[], query: string): RecallEntry[] {
  const term = query.trim().toLowerCase()
  return term ? items.filter((item) => matches(item, term)) : items
}

export type RecallOrigin = { selected: string; bookId: string; noteId?: string }

export function referenceIndex(items: RecallEntry[], selected?: string) {
  if (!selected) return -1
  return items.findIndex(
    (item) => selected.startsWith(item.kind + '/' + item.id + '/') && identity(item) === selected,
  )
}

export function currentOrigin(data: Library, origin: RecallOrigin) {
  const book = data.books.find((b) => b.id === origin.bookId)
  return !!book && referenceIndex(recallEntries(book, data).items, origin.selected) >= 0
}

/** Compact change detector, like Studio's publication stamp. A restored note
 * can reuse an ID and timestamp while its text or citation has changed. */
export function identity(item: RecallEntry): string {
  const s = item.source
  const text = JSON.stringify([
    item.title === s.quote ? null : item.title,
    item.kind === 'note'
      ? [item.note.created, item.note.updated, item.note.body, item.note.question, item.note.tags]
      : item.color,
    [
      s.bookId,
      s.page,
      s.fraction,
      s.start,
      s.end,
      s.highlightId,
      s.quote,
      ...(s.entryId ? [s.entryId] : []),
      ...(s.parts ? [s.parts] : []),
    ],
  ])
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i)
    a = Math.imul(a ^ unit, 16777619)
    b = Math.imul(b, 33) ^ unit
  }
  return [item.kind, item.id, text.length, a >>> 0, b >>> 0].join('/')
}

export function correction(item: RecallEntry, attempt: string): Partial<Note> {
  return {
    body: attempt,
    source: { ...item.source },
    links: item.kind === 'note' && item.note.role !== 'reference' ? [item.id] : [],
    tags: item.kind === 'note' ? [...item.note.tags] : [],
  }
}
