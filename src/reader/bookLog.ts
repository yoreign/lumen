import { fromHighlight } from '../passages'
import type { Flashcard } from '../recall/types'
import type { Book, Library, Note, Source } from '../types'
import { download } from '../utils'
import type { Bookmark } from './Bookmarks'

export type Entry = { id: string; title: string; source: Source } & (
  | { kind: 'highlight'; color: string }
  | { kind: 'bookmark' }
  | { kind: 'note'; note: Note }
  | { kind: 'card'; card: Flashcard }
)

// Even an automatically suggested bookmark name can be edited. It isn't a quotation.
export function bookmarkSource(bookId: string, { page, fraction }: Bookmark): Source {
  return { bookId, page, fraction, quote: '' }
}

export function bookEntries(
  book: Book,
  { notes, cards, highlights }: Pick<Library, 'notes' | 'cards' | 'highlights'>,
) {
  const rows: Entry[] = []
  const citations = new Map<string, Source>()
  for (const mark of highlights) {
    if (mark.bookId === book.id)
      rows.push({
        id: mark.id,
        kind: 'highlight',
        color: mark.color,
        title: mark.quote,
        source: fromHighlight(mark),
      })
  }
  for (const place of book.bookmarks ?? []) {
    rows.push({
      id: place.page + '-' + place.fraction,
      kind: 'bookmark',
      title: place.label || 'Saved position',
      source: bookmarkSource(book.id, place),
    })
  }
  for (const note of notes) {
    if (note.source?.bookId !== book.id) continue
    citations.set(note.id, note.source)
    rows.push({
      id: note.id,
      kind: 'note',
      note,
      title: note.title || 'Untitled note',
      source: note.source,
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
      (a.source.start ?? 0) - (b.source.start ?? 0),
  )
}

export function matches(row: Entry, query: string) {
  if (!query || row.title.toLowerCase().includes(query)) return true
  if (row.kind === 'highlight') return row.color.toLowerCase().includes(query)
  if (row.source.quote.toLowerCase().includes(query)) return true
  if (row.kind === 'note')
    return (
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

export function downloadLog(book: Book, rows: Entry[]) {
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
      result.push('### ' + line(row.title))
      if (row.source.quote) result.push(quote(row.source.quote))
      if (row.note.question) result.push('**Recall question**\n\n' + literal(row.note.question))
      if (row.note.body) result.push(literal(row.note.body))
      if (row.note.tags.length) result.push(row.note.tags.map(line).join(' · '))
    }
  }
  const name = Array.from(book.title.trim().replace(/\s+/g, ' ')).slice(0, 65).join('')
  download(
    new Blob([result.join('\n\n') + '\n'], { type: 'text/markdown;charset=utf-8' }),
    'Reading log - ' + name + '.md',
  )
}
