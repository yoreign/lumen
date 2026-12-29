import type { Library } from '../types'

// Several cards can share one diagram in a backup.
function cardImages(data: Library) {
  const ids = new Set<string>()
  for (const card of data.cards) if (card.figure) ids.add(card.figure.id)
  return ids.size
}

export const inventory = (data: Library) => ({
  Books: data.books.length,
  Notes: data.notes.length,
  Highlights: data.highlights.length,
  Flashcards: data.cards.length,
  'Card images': cardImages(data),
  Reviews: data.logs.length,
  Boards: data.boards?.length ?? 0,
  'Note versions': data.noteHistory?.length ?? 0,
})

export type Inventory = ReturnType<typeof inventory>
