import { takeHighlight } from '../passages'
import type { Library } from '../types'

// Several cards can share one diagram in a backup.
function cardImages(data: Library) {
  const ids = new Set<string>()
  for (const card of data.cards) if (card.figure) ids.add(card.figure.id)
  return ids.size
}

// Count notebooks in the total. Individual entries have a separate line.
// Include independent highlights from older backups the same way the reader does.
export function noteCounts({ notes, highlights }: Pick<Library, 'notes' | 'highlights'>) {
  const books = new Set(highlights.map((mark) => mark.bookId))
  const marks = new Map(highlights.map((mark) => [mark.id, mark]))
  let main = 0,
    fleeting = 0,
    entries = 0
  for (const note of notes) {
    if (note.role === 'reference') {
      entries++
      books.add(note.source?.bookId ?? note.id)
      if (note.source) takeHighlight(marks, { ...note.source, entryId: note.id })
    } else if (note.role === 'fleeting') fleeting++
    else main++
  }
  return {
    Notes: main + fleeting + books.size,
    'Main notes': main,
    'Fleeting notes': fleeting,
    'Reference notes': books.size,
    'Reference entries': entries + marks.size,
  }
}

export const inventory = (data: Library) => ({
  Books: data.books.length,
  ...noteCounts(data),
  Highlights: data.highlights.length,
  Flashcards: data.cards.length,
  'Flashcard images': cardImages(data),
  Reviews: data.logs.length,
  Boards: data.boards?.length ?? 0,
  'Named maps': data.boards?.filter((b) => b.structure).length ?? 0,
  'Deleted reference entries': data.deletedEntries?.length ?? 0,
  'Note versions': data.noteHistory?.length ?? 0,
})

export type Inventory = ReturnType<typeof inventory>
