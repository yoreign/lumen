import { useMemo, useState } from 'react'
import { BookOpen, Check, ChevronsUpDown, FileText, Highlighter, Link2, Shuffle } from 'lucide-react'
import { byDate } from './context'
import { entryForSource, entrySource, sourcesOf } from './zettel/references'
import { fromHighlight } from './passages'
import { rankedMatches } from './search'
import { useVisibility } from './assistant/visibility'
import type { Book, Library, Note, Source } from './types'

export type Material = {
  id: string
  title: string
  body: string
  note?: Note
  source?: Source
}

function passage(source: Source, book?: Book): Material {
  return {
    id: 'passage/' + (source.highlightId ?? source.bookId + '/' + source.page + '/' + source.start),
    title:
      (book?.title || 'Saved passage') + (book?.format === 'epub' ? ' · § ' : ' · p. ') + source.page,
    source,
    body: source.quote,
  }
}
function fromReading(item: Material) {
  return !item.note || item.note.role === 'reference'
}

export function useMaterials(data: Library, id: string) {
  const allowed = useVisibility()
  const [selected, setSelected] = useState(id)
  const books = useMemo(() => new Map(data.books.map((b) => [b.id, b])), [data.books])
  const notes = useMemo(() => data.notes.slice().sort(byDate), [data.notes])
  const items = useMemo(
    () => [
      ...notes
        .map((note): Material => {
          const source = entrySource(note) ?? note.source
          // Bare highlights are passages. Retain the original identity for old
          // sessions which recorded a note, including a later-cleared comment.
          if (
            note.role === 'reference' &&
            source?.quote &&
            !note.body.trim() &&
            !note.question &&
            note.id !== data.flow?.noteId
          )
            return { ...passage(source, books.get(source.bookId)), id: note.id }
          return { id: note.id, title: note.title, body: note.body, source, note }
        })
        .sort((a, b) => Number(fromReading(a)) - Number(fromReading(b))),
      ...data.highlights
        .filter((h) => h.quote.trim() && !h.hidden && !entryForSource(data, fromHighlight(h)))
        .map((mark) => passage(fromHighlight(mark), books.get(mark.bookId))),
    ],
    [notes, data.highlights, data.flow?.noteId, books],
  )
  const noteId = data.flow?.noteId
  const excerpt = data.flow?.passage
  // Preserve explicit choices and resumable sessions. Default and shuffled
  // prompts must not expose an answer from another unfinished exercise.
  const automatic = useMemo(
    () =>
      !allowed.concealed || data.flow
        ? items
        : items.filter((item) => (item.note ? allowed.note(item.note) : allowed.source(item.source))),
    [items, allowed, !!data.flow],
  )
  const current = useMemo(() => {
    // Only a fresh picker can default to the first item. An older backup
    // can still hold an answer after its starting note has disappeared.
    if (noteId) return items.find((item) => item.note?.id === noteId)
    if (excerpt) return passage(excerpt, books.get(excerpt.bookId))
    return items.find((item) => item.id === selected) ?? automatic[0]
  }, [items, selected, noteId, excerpt, books, automatic])
  function move(delta: number) {
    const i = items.findIndex((item) => item.id === current?.id)
    if (items.length) setSelected(items[(i + delta + items.length) % items.length].id)
  }
  return { current, items, automatic, allowed, notes, setSelected, move }
}

export function MaterialPicker({
  current,
  items,
  automatic,
  select,
  book,
  linked,
}: {
  current: Material
  items: Material[]
  automatic: Material[]
  select: (id: string) => void
  book?: Book
  linked: number
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [passages, showPassages] = useState(fromReading(current))
  const both = items.length > 1 && !fromReading(items[0]) && fromReading(items.at(-1)!)
  const matches = useMemo(() => {
    if (!open) return []
    const ranked = rankedMatches<Material>(q, 61)
    for (const item of items) {
      if (both && fromReading(item) !== passages) continue
      ranked.add(
        item.note ? item.title : item.body,
        () =>
          item.note
            ? [
                item.body,
                item.note.question,
                item.note.tags.join(' '),
                ...sourcesOf(item.note).map((s) => s.quote),
              ].join(' ')
            : item.title,
        () => item,
      )
      if (ranked.full()) break
    }
    return ranked.results()
  }, [items, q, both, passages, open])
  function pick(id: string) {
    select(id)
    setOpen(false)
    setQ('')
  }
  return (
    <div className="flow-pick">
      <div className="between">
        <span>
          {current.note?.role === 'reference'
            ? 'Reference entry'
            : current.note
              ? 'Starting note'
              : 'Starting passage'}
        </span>
        {automatic.some((n) => n.id !== current.id) && (
          <button
            onClick={() => {
              const rest = automatic.filter((n) => n.id !== current.id)
              pick(rest[Math.floor(Math.random() * rest.length)].id)
            }}
          >
            <Shuffle size={15} />
            Shuffle
          </button>
        )}
      </div>
      <button
        className="flow-choice"
        onClick={() => {
          showPassages(fromReading(current))
          setOpen(!open)
        }}
        aria-expanded={open}
      >
        {current.note ? <FileText size={19} /> : <Highlighter size={19} />}
        <span className="grow truncate">{current.note ? current.title : current.body}</span>
        <ChevronsUpDown size={17} />
      </button>
      {open ? (
        <>
          {both && (
            <div className="flow-kinds">
              <button aria-pressed={!passages} onClick={() => showPassages(false)}>
                Notes
              </button>
              <button aria-pressed={passages} onClick={() => showPassages(true)}>
                Reference entries
              </button>
            </div>
          )}
          <input
            autoFocus
            aria-label="Search study material"
            className="flow-filter"
            value={q}
            placeholder={passages ? 'Find a reference entry…' : 'Find a note…'}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') {
                e.preventDefault()
                setOpen(false)
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                if (matches[0]) pick(matches[0].id)
              }
            }}
          />
          <div className="flow-list">
            {matches.slice(0, 60).map((n) => (
              <button key={n.id} onClick={() => pick(n.id)}>
                <span className="truncate">{n.note ? n.title : n.body}</span>
                {n.id === current.id && <Check size={16} />}
              </button>
            ))}
            {!matches.length && <small>No matches. Try another phrase.</small>}
            {matches.length > 60 && (
              <small>Showing the first 60 matches. Type more to narrow the list.</small>
            )}
          </div>
        </>
      ) : (
        <div className="flow-source">
          {book && (
            <span className="row truncate">
              <BookOpen size={14} />
              {current.note ? book.title : current.title}
            </span>
          )}
          <span className="row">
            <Link2 size={14} />
            {linked} {current.note ? 'linked' : 'from this book'}
          </span>
          {both && (
            <button
              className="flow-link"
              onClick={() => {
                setQ('')
                showPassages(!fromReading(current))
                setOpen(true)
              }}
            >
              {fromReading(current) ? 'Use a note' : 'Use a reference entry'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
