import { fromHighlight, samePassage } from '../passages'
import type { Flashcard } from '../recall/types'
import type { Book, Highlight, Library, Note, Source } from '../types'
import { download } from '../utils'
import { entrySource, sourcesOf } from '../zettel/references'
import { titleFromText } from '../zettel/roles'
import type { Bookmark } from './Bookmarks'

export type Entry = { id: string; title: string; source: Source } & (
  | { kind: 'highlight'; color: string }
  | { kind: 'bookmark' }
  | { kind: 'note'; note: Note; mark?: Highlight }
  | { kind: 'card'; card: Flashcard }
)

// Even an automatically suggested bookmark name can be edited. It isn't a quotation.
export function bookmarkSource(bookId: string, { page, fraction }: Bookmark): Source {
  return { bookId, page, fraction, quote: '' }
}

// Keep the reading-log order at a shared location. Book recall uses that
// order when switching between a passage and the notes that cite it.
function order(row: Entry) {
  if (row.kind === 'highlight' || (row.kind === 'note' && row.mark)) return 0
  return row.kind === 'bookmark' ? 1 : row.kind === 'note' ? 2 : 3
}

export function bookEntries(
  book: Book,
  { notes, cards, highlights }: Pick<Library, 'notes' | 'cards' | 'highlights'>,
) {
  const rows: Entry[] = []
  const citations = new Map<string, Source>()
  const marks = new Map(
    highlights.filter((mark) => mark.bookId === book.id).map((mark) => [mark.id, mark]),
  )
  for (const place of book.bookmarks ?? []) {
    rows.push({
      id: place.page + '-' + place.fraction,
      kind: 'bookmark',
      title: place.label || 'Saved position',
      source: bookmarkSource(book.id, place),
    })
  }
  for (const note of notes) {
    const reference = note.role === 'reference'
    const source = reference ? entrySource(note) : sourcesOf(note).find((s) => s.bookId === book.id)
    if (source?.bookId !== book.id) continue
    citations.set(note.id, source)
    // A highlight and its comment form a single reference entry. A main
    // note citing that same passage must never consume the highlight.
    const candidate = reference && source.highlightId ? marks.get(source.highlightId) : undefined
    const mark = candidate && samePassage(fromHighlight(candidate), source) ? candidate : undefined
    if (mark) marks.delete(mark.id)
    rows.push({
      id: note.id,
      kind: 'note',
      note,
      title: note.title || source.quote || 'Untitled note',
      source,
      mark,
    })
  }
  // Preserve independent marks from older reading logs and imported data.
  for (const mark of marks.values()) {
    rows.push({
      id: mark.id,
      kind: 'highlight',
      color: mark.color,
      title: mark.quote,
      source: fromHighlight(mark),
    })
  }
  // A card may cite a passage directly, through its note, or both. Prefer its
  // direct location when available and never list one card twice.
  for (const card of cards) {
    const source =
      card.source?.bookId === book.id ? card.source : card.noteId && citations.get(card.noteId)
    if (source) rows.push({ id: card.id, kind: 'card', card, title: card.front, source })
  }
  return rows.sort(
    (a, b) =>
      a.source.page - b.source.page ||
      (a.source.fraction ?? 0) - (b.source.fraction ?? 0) ||
      (a.source.start ?? 0) - (b.source.start ?? 0) ||
      order(a) - order(b),
  )
}

export function matches(row: Entry, query: string) {
  if (!query || row.title.toLowerCase().includes(query)) return true
  if (row.kind === 'highlight') return row.color.toLowerCase().includes(query)
  if (row.source.quote.toLowerCase().includes(query)) return true
  if (row.kind === 'note')
    return (
      row.mark?.color.toLowerCase().includes(query) ||
      row.note.body.toLowerCase().includes(query) ||
      row.note.question?.toLowerCase().includes(query) ||
      row.note.tags.some((t) => t.toLowerCase().includes(query))
    )
  if (row.kind === 'card')
    return [row.card.deck, row.card.back, row.card.figure?.description].some((text) =>
      text?.toLowerCase().includes(query),
    )
  return false
}

// Render book metadata and excerpts as literal Markdown text. Imported source
// text can contain markup, including remote image references.
function literal(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\*_\[\]~|`]/g, '\\$&')
    .replace(/^([ \t]*)([#=+-])/gm, '$1\\$2')
}
const line = (value: string) => literal(value.replace(/\s+/g, ' ').trim())
const quote = (value: string) => '> ' + literal(value).replaceAll('\n', '\n> ')

export function readingLog(book: Book, rows: Entry[]) {
  const result = [
    '# ' + line(book.title),
    [line(book.author), book.format.toUpperCase()].filter(Boolean).join(' · '),
  ]
  let page = 0
  for (const row of rows) {
    if (row.kind === 'card') continue
    if (page !== row.source.page) {
      page = row.source.page
      result.push('## ' + (book.format === 'pdf' ? 'Page ' : 'Section ') + page)
    }
    if (row.kind === 'highlight') result.push(quote(row.title))
    if (row.kind === 'bookmark') {
      const percent = Math.round((row.source.fraction ?? 0) * 100)
      result.push('- Bookmark · ' + percent + '% · ' + line(row.title))
    }
    if (row.kind === 'note') {
      result.push(
        '### ' +
          (row.note.role === 'reference'
            ? 'Reference entry' +
              (row.title === titleFromText(row.source.quote) ? '' : ' · ' + line(row.title))
            : line(row.title)),
      )
      if (row.source.quote) result.push(quote(row.source.quote))
      if (row.note.question) result.push('**Recall question**\n\n' + literal(row.note.question))
      if (row.note.body) result.push(literal(row.note.body))
      if (row.note.tags.length) result.push(row.note.tags.map(line).join(' · '))
    }
  }
  return result.join('\n\n') + '\n'
}

export function downloadLog(book: Book, rows: Entry[]) {
  const name = Array.from(book.title.trim().replace(/\s+/g, ' ')).slice(0, 65).join('')
  download(
    new Blob([readingLog(book, rows)], { type: 'text/markdown;charset=utf-8' }),
    'Reading log - ' + name + '.md',
  )
}
