import { citationIndex } from '../library/citations'
import { bookEntries, type Entry } from '../reader/bookLog'
import type { Library } from '../types'
import { usedEntries } from './references'

export type ReferenceRow = Extract<Entry, { kind: 'note' | 'highlight' }>

// Group once before sorting each book. A shelf search or export should never
// scan every library item once per book. The notebook owns mark matching and
// ordering, including independent highlights from an earlier Lumen library.
export function referenceBooks({
  books,
  notes,
  highlights,
}: Pick<Library, 'books' | 'notes' | 'highlights'>) {
  const groups = new Map(
    books.map((book) => [
      book.id,
      { book, notes: [] as Library['notes'], highlights: [] as Library['highlights'] },
    ]),
  )
  for (const n of notes) {
    if (n.role === 'reference' && n.source) groups.get(n.source.bookId)?.notes.push(n)
  }
  for (const mark of highlights) groups.get(mark.bookId)?.highlights.push(mark)
  return Array.from(groups.values())
    .filter((g) => g.notes.length || g.highlights.length)
    .map(({ book, notes, highlights }) => ({
      book,
      entries: bookEntries({ ...book, bookmarks: undefined }, { notes, highlights, cards: [] }).filter(
        (row): row is ReferenceRow => row.kind === 'highlight' || row.kind === 'note',
      ),
    }))
}

export function usedReferenceRows(data: Library) {
  const entries = usedEntries(data)
  // Older highlights can be cited before they have a comment or entry ID.
  // Their namespace is separate from the IDs of notes.
  const marks = data.highlights.some((mark) => !mark.entryId) ? citationIndex(data) : undefined
  return (entry: Entry) => {
    if (entry.kind !== 'highlight') return entries.has(entry.id)
    const hits = marks?.get(entry.id)
    return Boolean(hits?.notes.length || hits?.cards.length)
  }
}
