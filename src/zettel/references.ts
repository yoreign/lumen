import type { Highlight, Library, Note, Source } from '../types'
import { uid } from '../utils'
import { extendsPassage, fromHighlight, passageKey } from '../passages'
import { indexNotes, normalize } from '../links'
import { captureTitle } from './roles'
import { isMain } from './branches'

/** One addressable entry per passage. A book's reference note is the ordered
 * view of these records, never a second copy of the writing or the mark. */
export function sourcesOf(note: Partial<Note>): Source[] {
  return note.sources ?? (note.source ? [note.source] : [])
}
export function entrySource(note: Note): Source | undefined {
  if (note.role !== 'reference' || !note.source) return
  return { ...note.source, entryId: note.id }
}
export function withSources<T extends Partial<Note>>(note: T, sources: Source[]): T {
  return {
    ...note,
    source: sources[0],
    sources: sources.length ? sources : undefined,
  }
}

function entryIndex(notes: Note[]) {
  const entries = new Map<string, Note>()
  const marks = new Map<string, Note | null>()
  const spans = new Map<string, Note | null>()
  for (const n of notes) {
    if (n.role !== 'reference' || !n.source) continue
    entries.set(n.id, n)
    const mark = n.source.highlightId
    if (mark) marks.set(mark, marks.has(mark) ? null : n)
    const key = passageKey(n.source)
    if (key) spans.set(key, spans.has(key) ? null : n)
  }
  return { entries, marks, spans }
}
const indexes = new WeakMap<Note[], ReturnType<typeof entryIndex>>()
function entriesIn(data: Pick<Library, 'notes'>) {
  let index = indexes.get(data.notes)
  if (!index) {
    index = entryIndex(data.notes)
    indexes.set(data.notes, index)
  }
  return index
}

// Earlier versions allowed more than one independent comment on a mark.
// A mark with several owners cannot identify one of them by array order.
export function sharedMark(data: Pick<Library, 'notes'>, id: string) {
  return entriesIn(data).marks.get(id) === null
}

export function entryForSource(data: Pick<Library, 'notes'>, source?: Source): Note | undefined {
  if (!source) return
  const index = entriesIn(data)
  // Never substitute a newer highlight or a namesake after a deletion.
  const candidate = source.entryId
    ? index.entries.get(source.entryId)
    : source.highlightId
      ? index.marks.get(source.highlightId)
      : index.spans.get(passageKey(source) ?? '')
  if (candidate?.source?.bookId === source.bookId && candidate.source.page === source.page)
    return candidate
}

export function ownedMark(data: Pick<Library, 'notes' | 'highlights'>, entry: Note) {
  const id = entry.source?.highlightId
  if (!id || sharedMark(data, id)) return
  const mark = data.highlights.find((h) => h.id === id)
  if (mark && entryForSource(data, fromHighlight(mark))?.id === entry.id) return mark
}
export function sameCitation(a: Source, b: Source) {
  if (a.bookId !== b.bookId || a.page !== b.page) return false
  if (a.entryId && b.entryId) return a.entryId === b.entryId
  if (a.highlightId && b.highlightId) return a.highlightId === b.highlightId
  const key = passageKey(a)
  return key !== undefined && key === passageKey(b)
}
/** References have no editable title. Keep their stable, unique wiki-link targets
 * independent of any comments or topics the reader adds later. */
export function entryName(data: Library, source: Source) {
  const names = new Set(data.notes.map((n) => normalize(n.title)))
  const book = data.books.find((b) => b.id === source.bookId)
  const fallback = (book?.format === 'epub' ? 'Section ' : 'Page ') + source.page
  return captureTitle(source.quote, names, fallback)
}

function newEntry(data: Library, source: Source, now: number): Note {
  const id = uid()
  return {
    id,
    role: 'reference',
    title: entryName(data, source),
    body: '',
    tags: [],
    links: [],
    source: { ...source, entryId: id },
    created: now,
    updated: now,
  }
}

/** A selection used directly in a saved note or flashcard also needs a
 * durable locator. Keep it uncolored until the reader highlights it. */
export function ensureEntry(data: Library, source: Source) {
  const note = entryForSource(data, source)
  if (note) return { data, source: entrySource(note)! }
  if (
    source.entryId ||
    !data.books.some((b) => b.id === source.bookId) ||
    (source.highlightId &&
      (sharedMark(data, source.highlightId) ||
        !data.highlights.some((h) => h.id === source.highlightId)))
  )
    return { data, source }
  const entry = newEntry(data, source, Date.now())
  const highlights = source.highlightId
    ? data.highlights.map((h) => (h.id === source.highlightId ? { ...h, entryId: entry.id } : h))
    : data.highlights
  return { data: { ...data, highlights, notes: [...data.notes, entry] }, source: entry.source! }
}

export function saveHighlight(data: Library, mark: Highlight): Library {
  const old = data.highlights.find((h) => h.id === mark.id)
  if (old && old.bookId !== mark.bookId) return data
  // Joining an earlier page is the only way a mark may change pages.
  // Keep every original range, its existing owner and its stable ID.
  const moving = old && old.page !== mark.page
  const owner = moving ? entryForSource(data, fromHighlight(old)) : undefined
  if (moving && (!owner || owner.id !== mark.entryId || !extendsPassage(old, mark))) return data
  if (old && sharedMark(data, old.id))
    return {
      ...data,
      highlights: data.highlights.map((h) =>
        h === old ? { ...old, color: mark.color, style: mark.style, hidden: false } : h,
      ),
    }
  const source = fromHighlight(mark)
  const found =
    owner ??
    entryForSource(data, source) ??
    (!old ? entryForSource(data, { ...source, highlightId: undefined }) : undefined)
  const id = found?.source?.highlightId ?? mark.id
  const now = Date.now()
  const entry = found ?? newEntry(data, source, now)
  const savedMark = { ...mark, id, entryId: entry.id, hidden: false }
  const locator = { ...source, highlightId: id, entryId: entry.id }
  const updated = { ...entry, source: locator, updated: now }
  return {
    ...data,
    highlights: data.highlights.some((h) => h.id === id)
      ? data.highlights.map((h) => (h.id === id ? savedMark : h))
      : [...data.highlights, savedMark],
    notes: found ? data.notes.map((n) => (n === found ? updated : n)) : [...data.notes, updated],
  }
}

export function setFlag(data: Library, id: string, flagged: boolean) {
  const note = data.notes.find((n) => n.id === id && n.role === 'reference')
  if (!note || !!note.flagged === flagged) return data
  return {
    ...data,
    notes: data.notes.map((n) => (n === note ? { ...note, flagged, updated: Date.now() } : n)),
  }
}

export function setMarkVisible(data: Library, id: string, visible: boolean) {
  const markId = data.notes.find((n) => n.id === id && n.role === 'reference')?.source?.highlightId
  if (!markId) return data
  return {
    ...data,
    highlights: data.highlights.map((h) => (h.id === markId ? { ...h, hidden: !visible } : h)),
  }
}

export function usedEntries(data: Library): Set<string> {
  const used = new Set<string>()
  const { byId, adjacent } = indexNotes(data.notes)
  const use = (s?: Source) => {
    const entry = entryForSource(data, s)
    if (entry) used.add(entry.id)
  }
  for (const note of data.notes) {
    if (isMain(note)) sourcesOf(note).forEach(use)
    else if (note.role === 'reference') {
      for (const id of adjacent.get(note.id) ?? []) if (isMain(byId.get(id)!)) used.add(note.id)
    }
  }
  for (const card of data.cards) {
    use(card.source)
    if (card.noteId && byId.get(card.noteId)?.role === 'reference') used.add(card.noteId)
  }
  return used
}

/** Keep inline markers and the ordered list in the same immutable change.
 * The marker number is only a display position, never a lookup into a book. */
export const marker = /\[\^([1-9]\d*)\]/g
export function replaceCitation<T extends Partial<Note>>(note: T, position: number, next?: Source): T {
  const sources = [...sourcesOf(note)]
  if (!sources[position]) return note
  const existing = next ? sources.findIndex((s, i) => i !== position && sameCitation(s, next)) : -1
  if (next && existing < 0) {
    sources[position] = next
    return withSources(note, sources)
  }
  sources.splice(position, 1)
  const body = note.body?.replace(marker, (m, num) => {
    let index = Number(num) - 1
    if (index > sources.length) return m
    if (index === position) {
      if (existing < 0) return ''
      index = existing
    }
    return '[^' + (index > position ? index : index + 1) + ']'
  })
  return withSources({ ...note, body }, sources)
}

export function addCitation<T extends Partial<Note>>(note: T, next: Source): T {
  const sources = sourcesOf(note)
  return sources.some((s) => sameCitation(s, next)) ? note : withSources(note, [...sources, next])
}
