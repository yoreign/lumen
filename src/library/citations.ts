import { isMain } from '../zettel/branches'
import { sourcesOf } from '../zettel/references'
import { indexNotes } from '../links'
import type { Flashcard } from '../recall/types'
import type { Board, Highlight, Library, Note, Source } from '../types'

type Citations = { notes: Note[]; cards: Flashcard[]; boards: Board[] }

// Match the reader's whitespace handling. Offsets count the original DOM
// characters, so the length of the displayed quotation cannot recover an end.
function quotation({ bookId, page, quote, start, end }: Source) {
  if (!bookId || !Number.isSafeInteger(page) || page < 1) return ''
  if (start !== undefined && (!Number.isSafeInteger(start) || start < 0)) return ''
  if (end !== undefined && (!Number.isSafeInteger(end) || end <= (start ?? 0))) return ''
  return quote.replace(/\s+/g, ' ').trim()
}

function occurrence({ bookId, page, start, end }: Source, text: string) {
  if (!text || start === undefined || end === undefined) return
  return JSON.stringify([bookId, page, start, end, text])
}

/** One bucket per highlight. Only direct citations count. A linked note may
 * concern a different passage, and a Studio pin is separate from publication. */
export function citationIndex({
  highlights,
  notes,
  cards,
  boards,
}: Pick<Library, 'highlights' | 'notes' | 'cards' | 'boards'>): Map<string, Citations> {
  const index = new Map<string, Citations>()
  if (!highlights.length) return index
  const byEntry = new Map<string, Highlight>()
  const byId = new Map<string, { mark: Highlight; text: string }>()
  const bySpan = new Map<string, Citations | null>()
  for (const mark of highlights) {
    const hits: Citations = { notes: [], cards: [], boards: [] }
    index.set(mark.id, hits)
    if (mark.entryId) byEntry.set(mark.entryId, mark)
    const text = quotation(mark)
    byId.set(mark.id, { mark, text })
    const key = occurrence(mark, text)
    // An ambiguous occurrence stays ambiguous even if there is a third copy.
    if (key) bySpan.set(key, bySpan.has(key) ? null : hits)
  }

  function match(source?: Source) {
    if (!source) return
    const text = quotation(source)
    if (!text) return
    const mark = source.entryId && byEntry.get(source.entryId)
    if (source.entryId && !mark && (!source.highlightId || byId.get(source.highlightId)?.mark.entryId))
      return
    const linked = mark ? byId.get(mark.id) : source.highlightId && byId.get(source.highlightId)
    if (linked) {
      // A live ID can disambiguate repeated text. A conflict must never
      // redirect the citation to a different mark, even at an exact span.
      const { mark } = linked
      if (source.bookId !== mark.bookId || source.page !== mark.page || text !== linked.text) return
      if (source.start !== undefined && mark.start !== undefined && source.start !== mark.start) return
      if (source.end !== undefined && mark.end !== undefined && source.end !== mark.end) return
      const start = source.start ?? mark.start
      const end = source.end ?? mark.end
      if (start !== undefined && end !== undefined && end <= start) return
      return index.get(mark.id)
    }
    // Selections made independently, or before a highlight was deleted and
    // recreated, need a unique complete span. A scroll fraction is only a hint.
    const key = occurrence(source, text)
    if (key) return bySpan.get(key)
  }

  const linked = indexNotes(notes)
  function direct(id: string) {
    const entry = linked.byId.get(id)
    return entry?.role === 'reference' ? match(entry.source) : undefined
  }
  for (const n of notes) {
    if (!isMain(n)) continue
    const include = (hits?: Citations | null) => {
      if (hits && hits.notes.at(-1) !== n) hits.notes.push(n)
    }
    for (const source of sourcesOf(n)) include(match(source))
    for (const id of linked.adjacent.get(n.id) ?? []) include(direct(id))
  }
  for (const card of cards) {
    const hits = match(card.source)
    hits?.cards.push(card)
    const origin = card.noteId ? direct(card.noteId) : undefined
    if (origin && origin !== hits) origin.cards.push(card)
  }
  for (const board of boards ?? []) {
    for (const item of board.items) {
      const hits = match(item.source)
      // All references to this board are visited together.
      if (hits && hits.boards.at(-1) !== board) hits.boards.push(board)
    }
  }
  return index
}
