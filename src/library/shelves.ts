import { sourcesOf } from '../zettel/references'
import type { Book, Library } from '../types'

/** Preserve a legible display name while treating changes in spacing or case as the same shelf. */
export function cleanShelf(value: string): string {
  return Array.from(value.normalize('NFC').replace(/\s+/g, ' ').trim()).slice(0, 60).join('').trim()
}

export function shelfKey(value: string) {
  return cleanShelf(value).toLowerCase()
}

export function shelfNames(names?: string[]) {
  const distinct = new Map<string, string>()
  for (const raw of names ?? []) {
    const name = cleanShelf(raw)
    if (name && !distinct.has(name.toLowerCase())) distinct.set(name.toLowerCase(), name)
  }
  return [...distinct.values()]
}

export function shelved(book: Book, key: string) {
  return !!book.shelves?.some((s) => shelfKey(s) === key)
}

export function listShelves(books: Book[]) {
  const shelves = new Map<string, { key: string; name: string; count: number }>()
  let unfiled = 0
  for (const book of books) {
    const names = shelfNames(book.shelves)
    if (!names.length) unfiled++
    for (const name of names) {
      const key = shelfKey(name)
      const existing = shelves.get(key)
      if (existing) existing.count++
      else shelves.set(key, { key, name, count: 1 })
    }
  }
  return {
    names: [...shelves.values()].sort((a, b) => compare.compare(a.name, b.name)),
    unfiled,
  }
}

/** Removing the last member removes only the shelf. A book may belong to many shelves. */
export function saveShelf(books: Book[], previous: string, name: string, selected: Set<string>) {
  const key = shelfKey(previous)
  const value = cleanShelf(name)
  return books.map((book) => {
    const add = !!value && selected.has(book.id)
    if (!add && !(key && shelved(book, key))) return book
    const rest = (book.shelves ?? []).filter((s) => shelfKey(s) !== key)
    const shelves = shelfNames(add ? [...rest, value] : rest)
    return { ...book, shelves: shelves.length ? shelves : undefined }
  })
}

export function readingStatus(b: Book) {
  if (b.finished) return 'Finished'
  return b.opened != null || b.page > 1 || b.fraction > 0 ? 'Reading' : 'Unopened'
}
export function progress(b: Book) {
  return Math.min(100, Math.round((100 * (b.page - 1 + b.fraction)) / b.pages))
}
export function recentFirst(a: Book, b: Book) {
  return Math.max(b.updated, b.opened ?? 0) - Math.max(a.updated, a.opened ?? 0)
}

export const deskPlaces = 3
export function deskBooks(books: Book[]) {
  const rank = (b: Book) => (b.pinned ? 2 : readingStatus(b) === 'Reading' ? 1 : 0)
  return books
    .filter((b) => !b.finished)
    .sort((a, b) => rank(b) - rank(a) || recentFirst(a, b))
    .slice(0, deskPlaces)
}

const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export const formats = ['All', 'PDF', 'EPUB'] as const
export const statuses = ['All statuses', 'Reading', 'Unopened', 'Finished', 'Pinned'] as const
export const orders = ['Recent', 'Title', 'Author', 'Position'] as const
export type Filters = {
  shelf: string | null // null means unfiled. An empty string shows all books.
  query: string
  format: (typeof formats)[number]
  status: (typeof statuses)[number]
  sort: (typeof orders)[number]
}
export const defaults: Filters = {
  shelf: '',
  query: '',
  format: 'All',
  status: 'All statuses',
  sort: 'Recent',
}
export function bookMatches(book: Book, term: string) {
  return !term || [book.title, book.author].join(' ').toLowerCase().includes(term)
}
export function filteredBooks(books: Book[], { query, format, status, shelf, sort }: Filters) {
  const term = query.toLowerCase().trim()
  const visible = books.filter(
    (b) =>
      (format === 'All' || format === b.format.toUpperCase()) &&
      (shelf === null ? !shelfNames(b.shelves).length : !shelf || shelved(b, shelf)) &&
      (status === 'All statuses' || (status === 'Pinned' ? b.pinned : readingStatus(b) === status)) &&
      bookMatches(b, term),
  )
  const titleOrder = (a: Book, b: Book) => compare.compare(a.title, b.title)
  if (sort === 'Recent') return visible.sort(recentFirst)
  if (sort === 'Author')
    return visible.sort((a, b) => compare.compare(a.author, b.author) || titleOrder(a, b))
  if (sort === 'Position') return visible.sort((a, b) => progress(b) - progress(a) || titleOrder(a, b))
  return visible.sort(titleOrder)
}

/** Same inclusion rule as a book notebook. A card can match via either source, but counts once. */
export function bookStudy(books: Book[], { notes, cards }: Pick<Library, 'notes' | 'cards'>) {
  const ids = new Set(books.map((b) => b.id))
  const related = new Set(
    notes.filter((n) => sourcesOf(n).some((s) => ids.has(s.bookId))).map((n) => n.id),
  )
  return {
    notes: notes.filter((n) => related.has(n.id) && (!n.role || n.role === 'main')).length,
    cards: cards.filter(
      (c) => (c.source && ids.has(c.source.bookId)) || (c.noteId && related.has(c.noteId)),
    ),
  }
}
