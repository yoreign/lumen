import { normalize } from './links'
import { exampleTitle, exampleTrainId, unchangedTrain } from './maps/example'
import {
  addExamples,
  sameGuideFile,
  starterBoard,
  starterCard,
  starterGuide,
  starterNote,
} from './seedContent'
import type { Board, Book, Library } from './types'
export { blank, seed } from './seedContent'

function plainGuide(book: Book) {
  return (
    starterGuide(book) &&
    !book.bookmarks?.length &&
    !book.shelves?.length &&
    !book.finished &&
    !book.pinned
  )
}

function sampleBoard(board: Board) {
  return starterBoard(board) || unchangedTrain(board)
}

export function starterOnly(data: Library) {
  return (
    data.books.length > 0 &&
    !!(data.notes.length || data.cards.length || data.boards?.length) &&
    !data.highlights.length &&
    !data.noteHistory?.length &&
    !data.deletedEntries?.length &&
    data.books.every(plainGuide) &&
    data.notes.every(starterNote) &&
    data.cards.every(starterCard) &&
    !data.boards?.some((b) => !sampleBoard(b))
  )
}

// Identify live records once. A saved link, log, session or map step can
// never make a record eligible for removal just by naming a starter ID.
function removals(data: Library) {
  const books = new Set(data.books.filter(plainGuide).map((b) => b.id))
  for (const highlight of data.highlights) books.delete(highlight.bookId)
  // A page comment may be the only thing in the book's reference note.
  for (const n of data.notes) if (n.role === 'reference' && n.source) books.delete(n.source.bookId)
  const candidates = data.notes.filter(starterNote)
  const notes = new Set(candidates.map((n) => n.id))
  // A legacy archive can have two owners for a wiki title. Removing
  // either could silently send a written link to the other.
  if (notes.size) {
    const titles = new Map(candidates.map((n) => [normalize(n.title), n.id]))
    for (const n of data.notes) {
      const id = titles.get(normalize(n.title))
      if (id && id !== n.id) {
        notes.delete(id)
        notes.delete(n.id)
      }
    }
  }
  // A reverted note can still have authored versions worth keeping.
  for (const { note } of data.noteHistory ?? []) notes.delete(note.id)
  // Never orphan a personal branch via Settings → Remove examples.
  for (const n of data.notes) if (n.predecessor) notes.delete(n.predecessor)
  const cards = new Set(data.cards.filter(starterCard).map((c) => c.id))
  const boards = new Set(data.boards?.filter(sampleBoard).map((b) => b.id))
  return {
    books,
    notes,
    cards,
    boards,
    get any() {
      return !!(books.size || notes.size || cards.size || boards.size)
    },
  }
}

// Without file access a guide's metadata alone cannot identify a sample.
export function hasExamples(data: Library) {
  const { notes, cards, boards } = removals(data)
  return !!(notes.size || cards.size || boards.size)
}

export function exampleMapWarning(data: Library, removed = removals(data)) {
  const boards = data.boards ?? []
  const train = boards.find((b) => b.id === exampleTrainId)
  const parts: string[] = []
  if (removed.boards.has(exampleTrainId))
    parts.push('This also removes the unchanged sample structure note.')
  else if (train?.title === exampleTitle)
    parts.push('Your edited sample structure note and its Studio work stay.')
  if (
    boards.some(
      (b) =>
        !removed.boards.has(b.id) &&
        (b.structure?.steps.some((s) => removed.notes.has(s.noteId)) ||
          b.items.some((item) => item.noteId && removed.notes.has(item.noteId))),
    )
  )
    parts.push(
      'Links to starter notes in your maps or boards will show as missing. Add examples again to reconnect to fresh copies.',
    )
  return parts.join(' ')
}

export function exampleWarning(data: Library, removed = removals(data)) {
  if (!removed.any)
    return 'Add three illustrated guides, 15 main notes, 12 flashcards and a Studio board. Fresh copies use separate names where needed. Your existing work stays.'
  const count = (size: number, name: string) => (size ? size + ' ' + name + (size === 1 ? '' : 's') : '')
  const list = new Intl.ListFormat('en').format(
    [
      count(removed.books.size, 'guide'),
      count(removed.notes.size, 'main note'),
      count(removed.cards.size, 'flashcard'),
      count(removed.boards.size, 'board'),
    ].filter(Boolean),
  )
  return [
    'This removes ' +
      list +
      ' plus their reading progress and flashcard reviews. Personal work, edited examples and guides with bookmarks, highlights or comments stay. Links to removed examples become unavailable.',
    exampleMapWarning(data, removed),
    data.forecast?.active &&
      removed.notes.has(data.forecast.active.noteId) &&
      'This closes the current one-day check. Any saved scores will remain.',
    data.flow?.noteId &&
      removed.notes.has(data.flow.noteId) &&
      data.flow.step < 4 &&
      'This also ends the open Flow session and removes its response.',
  ]
    .filter(Boolean)
    .join(' ')
}

// Bind the description and action to the same snapshot and verified files.
// If a guide changed or cannot be read, leave its entry and bytes alone.
export async function inspectExamples(data: Library, read: (id: string) => Promise<Blob>) {
  const removed = removals(data)
  const kept: string[] = []
  for (const book of data.books) {
    if (!removed.books.has(book.id)) continue
    try {
      if (await sameGuideFile(book, await read(book.id))) continue
      kept.push('“' + book.title + '” stays because the file differs from the original guide.')
    } catch {
      kept.push('The entry for “' + book.title + '” stays because its file could not be read.')
    }
    removed.books.delete(book.id)
  }
  const notice = kept.join(' ')
  return {
    source: data,
    removing: removed.any,
    notice,
    description: [exampleWarning(data, removed), notice].filter(Boolean).join(' '),
    apply: () => toggleExamples(data, removed),
  }
}

/** Pure collection transform. Always inspect stored files before a user-facing change. */
export function toggleExamples(
  data: Library,
  removed = removals(data),
): { data: Library; files: Record<string, Blob> } {
  if (!removed.any) return addExamples(data)
  return {
    data: {
      ...data,
      books: data.books.filter((b) => !removed.books.has(b.id)),
      notes: data.notes.filter((n) => !removed.notes.has(n.id)),
      cards: data.cards.filter((c) => !removed.cards.has(c.id)),
      logs: data.logs.filter((l) => !removed.cards.has(l.cardId)),
      boards: data.boards?.filter((b) => !removed.boards.has(b.id)),
      positions: Object.fromEntries(
        Object.entries(data.positions).filter(([id]) => !removed.notes.has(id)),
      ),
      flow: data.flow?.noteId && removed.notes.has(data.flow.noteId) ? undefined : data.flow,
      forecast:
        data.forecast?.active && removed.notes.has(data.forecast.active.noteId)
          ? { totals: data.forecast.totals }
          : data.forecast,
    },
    files: {},
  }
}
