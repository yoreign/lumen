import { markTerms } from '../marks'
import type { Book, Highlight } from '../types'
import type { citationIndex } from './citations'

export type HighlightView = { id?: string; index: number; query: string; all: boolean }

function normalize(text: string) {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** Retain the full, filtered Library order independent of the shelf's current page. */
export function readingOrder(
  books: Book[],
  highlights: Highlight[],
  index: ReturnType<typeof citationIndex>,
) {
  const groups = new Map(books.map((book) => [book.id, [] as Highlight[]]))
  for (const mark of highlights) groups.get(mark.bookId)?.push(mark)
  return books.flatMap((book) => {
    const title = normalize(book.title + ' ' + book.author)
    return groups
      .get(book.id)!
      .sort(
        (a, b) =>
          a.page - b.page ||
          (a.start ?? 0) - (b.start ?? 0) ||
          (a.end ?? 0) - (b.end ?? 0) ||
          (a.fraction ?? 0) - (b.fraction ?? 0),
      )
      .map((mark) => {
        const citations = index.get(mark.id)!
        const cited = !!(citations.notes.length || citations.cards.length)
        return { book, mark, citations, cited, title, text: normalize(mark.quote) }
      })
  })
}

export type Passage = ReturnType<typeof readingOrder>[number]

export function matchingPassages(items: Passage[], query: string) {
  const q = normalize(query)
  const matches = q
    ? items.filter(
        (item) => item.text.includes(q) || item.title.includes(q) || markTerms(item.mark).includes(q),
      )
    : items
  return { matches, uncited: matches.filter((item) => !item.cited) }
}

export function selection(items: Passage[], view: HighlightView) {
  const i = view.id ? items.findIndex((item) => item.mark.id === view.id) : -1
  return i >= 0 ? i : Math.max(0, Math.min(view.index, items.length - 1))
}
