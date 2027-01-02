import { sourcesOf } from '../zettel/references'
import { isMain } from '../zettel/branches'
import { literal } from '../links'
import { samePassage } from '../passages'
import type { Board, Book, Library, Source } from '../types'
import { labels, lanes } from './model'

const entity = (c: string) => '&#' + c.charCodeAt(0) + ';'

// GFM recognizes addresses even after decoding entities. Set those words
// as inline code, keeping HTML, wiki brackets and backticks outside the span.
const address = /:\/\/|www\.|@/i
function text(value: string) {
  const safe = address.test(value)
    ? value
        .split(/([^\s`\\[\]<>!]+)/)
        .map((part) => (address.test(part) ? '`' + part + '`' : literal(part)))
        .join('')
    : literal(value)
  return safe.replace(/!|^[#=+\- \t]|(?<=^\d{1,9})[.)](?=\s|$)/gm, entity)
}

const line = (s: string) => text(s.replace(/\s+/g, ' ').trim())
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
const blocks = (...parts: (string | undefined)[]) => parts.filter(Boolean).join('\n\n')
const ref = (kind: 'Note' | 'Source', n: number) => `[${kind} ${n}](#${kind.toLowerCase()}-${n})`

function citation(book: Book | undefined, source: Source, number: number) {
  const { quote, fraction } = source
  const unit = book ? (book.format === 'pdf' ? 'PDF page' : 'EPUB section') : 'page or section'
  function location({ page, start, end }: Pick<Source, 'page' | 'start' | 'end'>) {
    const position =
      start != null && end != null && end > start
        ? 'characters ' + (start + 1) + '–' + end
        : fraction != null
          ? Math.round(fraction * 100) + '% through'
          : undefined
    return join(unit + ' ' + page, position)
  }
  const label = book ? join(line(book.author), line(book.title)) : 'Book unavailable'
  return blocks(
    '### Source ' + number,
    join(label, (source.parts ?? [source]).map(location).join(' … ')),
    quote && '> ' + text(quote).replaceAll('\n', '\n> '),
  )
}

function bibliography(books: Map<string, Book>) {
  const entries: Source[] = []
  const groups = new Map<string, number[]>()
  function cite(source: Source) {
    const key = source.bookId + '/' + source.page + '/' + source.quote
    const group = groups.get(key) ?? []
    const index = group.find((i) => samePassage(entries[i], source))
    if (index == null) {
      group.push(entries.length)
      groups.set(key, group)
      entries.push({ ...source })
      return ref('Source', entries.length)
    }
    // A legacy citation may lack an offset or mark. Keep the strongest
    // known identity so it cannot bridge two conflicting occurrences.
    const known = entries[index]
    known.highlightId ??= source.highlightId
    known.start ??= source.start
    known.end ??= source.end
    known.fraction ??= source.fraction
    return ref('Source', index + 1)
  }
  return {
    cite,
    render: () => entries.map((source, i) => citation(books.get(source.bookId), source, i + 1)),
  }
}

function row(prefix: string, label: string, detail?: string) {
  const comment = detail?.trim()
  if (!comment) return prefix + label
  const next = '\n' + ' '.repeat(prefix.length)
  return prefix + (label ? label + ' — ' : '') + text(comment).replaceAll('\n', next)
}

/** A snapshot of the board. Published notes and memory attempts are separate work. */
export function studioMarkdown(data: Library, board: Board): string {
  if (board.hidden) throw Error('Show sources before exporting this board.')
  const books = new Map(data.books.map((book) => [book.id, book]))
  const sources = bibliography(books)
  const byId = new Map(data.notes.map((note) => [note.id, note]))
  const references = new Map<string, string>()
  const notes: string[] = []
  function noteRef(id: string) {
    const existing = references.get(id)
    if (existing) return existing
    const note = byId.get(id)
    if (!note) {
      const old = data.noteHistory?.find(
        (v) => v.kind === 'delete' && v.note.id === id && v.note.role !== 'reference',
      )
      return join('**Note unavailable**', old && line(old.note.title))
    }
    const title = line(note.title) || 'Untitled note'
    const number = notes.length + 1
    const heading = join(title, ...sourcesOf(note).map(sources.cite))
    notes.push(blocks('### Note ' + number, heading, text(note.body)))
    const label = join(title, ref('Note', number))
    references.set(id, label)
    return label
  }

  const { structure, draft } = board
  const result = ['# ' + (line(board.title) || 'Untitled board')]
  if (structure?.premise?.trim()) result.push(text(structure.premise.trim()))
  if (draft.trim()) result.push(blocks('## Synthesis', draft))
  if (structure?.steps.length) {
    const train = structure.kind === 'train'
    const indents = ['']
    let number = 0
    const rows = structure.steps
      .filter(({ noteId }) => {
        const note = byId.get(noteId)
        return !note || isMain(note)
      })
      .map(({ noteId, level = 0, reason }) => {
        const marker = train && level === 0 ? ++number + '. ' : '- '
        const prefix = (indents[level] ?? '') + marker
        indents[level + 1] = ' '.repeat(prefix.length)
        // Keep missing parents in place so their reasons and branches survive.
        return row(prefix, noteRef(noteId), reason)
      })
    result.push(blocks(train ? '## Structure note' : '## Topic hub', rows.join('\n')))
  }
  for (const lane of lanes) {
    const rows: string[] = []
    for (const item of board.items) {
      if (item.lane !== lane) continue
      let label = item.noteId ? noteRef(item.noteId) : line(item.title)
      if (item.source) {
        const book = books.get(item.source.bookId)
        label = join(label || (book && line(book.title)), sources.cite(item.source))
      }
      if (label || item.memo?.trim()) rows.push(row('- ', label, item.memo))
    }
    if (rows.length) result.push(blocks('## ' + labels[lane], rows.join('\n')))
  }
  if (notes.length) result.push('## Notes', notes.join('\n\n'))
  const entries = sources.render()
  if (entries.length) result.push('## Sources', entries.join('\n\n'))
  return result.join('\n\n') + '\n'
}
