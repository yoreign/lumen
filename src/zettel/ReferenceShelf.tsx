import { useMemo, useRef, useState } from 'react'
import { BookOpenText, ChevronRight, Flag, Search } from 'lucide-react'
import { useWorkspace } from '../context'
import { BookCover } from '../Desk'
import { normalize } from '../links'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { editable } from '../utils'
import { usedEntries } from './references'
import type { Note } from '../types'
import './sources.css'

export function ReferenceShelf() {
  const { active, data, go, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState('all')
  const groups = useMemo(() => {
    const used = filter === 'open' ? usedEntries(data) : null
    const q = normalize(query)
    const groups = new Map<string, Note[]>()
    const titles = new Map(data.books.map((b) => [b.id, b.title + ' ' + b.author]))
    for (const note of data.notes) {
      if (
        note.role !== 'reference' ||
        !note.source ||
        used?.has(note.id) ||
        (filter === 'flagged' && !note.flagged)
      )
        continue
      const key = note.source.bookId
      if (
        q &&
        !normalize(
          [titles.get(key), note.title, note.body, note.source.quote, note.source.page].join(' '),
        ).includes(q)
      )
        continue
      const existing = groups.get(key)
      if (existing) existing.push(note)
      else groups.set(key, [note])
    }
    return data.books
      .map((book) => ({ book, entries: groups.get(book.id) ?? [] }))
      .filter((g) => g.entries.length > 0)
      .sort((a, b) => b.book.updated - a.book.updated)
  }, [data, filter, query])
  useStudyKeys(active, (e) => {
    if (e.key === '/' && !editable(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault()
      field.current?.focus()
    }
  })
  const count = groups.reduce((sum, g) => sum + g.entries.length, 0)
  return (
    <div className="page reference-shelf">
      <div className="between wrap">
        <h1>Reference notes</h1>
        <button className="btn small-btn" onClick={() => go('library')}>
          <BookOpenText size={16} /> Open library
        </button>
      </div>
      <p className="muted">
        One reference note per book. Every highlight and page comment is saved here.
      </p>
      <div className="row wrap">
        <label className="row field-search">
          <Search size={16} />
          <input
            ref={field}
            type="search"
            aria-label="Search reference notes"
            placeholder="Book, passage or comment…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter reference entries"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All entries</option>
          <option value="flagged">Flagged for Inbox</option>
          <option value="open">No main note or flashcard</option>
        </select>
      </div>
      {groups.length > 0 ? (
        <>
          <p className="muted" role="status">
            {groups.length} {groups.length === 1 ? 'book' : 'books'} · {count}{' '}
            {count === 1 ? 'entry' : 'entries'}
          </p>
          <div className="reference-grid">
            {groups.map(({ book, entries }) => {
              const flags = entries.filter((n) => n.flagged).length
              const filtered = !!query.trim() || filter !== 'all'
              const open = (entryId?: string) => show({ kind: 'bookNotebook', id: book.id, entryId })
              return (
                <section key={book.id} className="panel reference-book">
                  <button
                    className="reference-book-open"
                    onClick={() => open(filtered ? entries[0].id : undefined)}
                  >
                    <BookCover book={book} />
                    <span className="grow stack">
                      <strong>{book.title}</strong>
                      <small className="muted">{book.author}</small>
                      <span className="row wrap">
                        {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
                        {flags > 0 && (
                          <span className="row">
                            <Flag size={13} />
                            {flags} flagged
                          </span>
                        )}
                      </span>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                  {filtered && (
                    <div className="reference-matches">
                      {entries.map((entry) => (
                        <button key={entry.id} onClick={() => open(entry.id)}>
                          <small>
                            {book.format === 'pdf' ? 'p. ' : '§ '}
                            {entry.source?.page}
                          </small>
                          <span>{entry.source?.quote || entry.body || entry.title}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </>
      ) : (
        <section className="panel empty-state">
          <BookOpenText size={31} />
          <h2>{query || filter !== 'all' ? 'No matching entries' : 'Keep a passage while you read'}</h2>
          <p>
            {query || filter !== 'all'
              ? 'Try another search or show all entries.'
              : 'Open a book, select a passage and choose Highlight. You can add a comment at any time.'}
          </p>
          {query || filter !== 'all' ? (
            <button
              className="btn"
              onClick={() => {
                setQuery('')
                setFilter('all')
              }}
            >
              Show all entries
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={() => (data.books.length ? go('library') : show({ kind: 'import' }))}
            >
              {data.books.length ? 'Choose a book' : 'Import PDF or EPUB'}
            </button>
          )}
        </section>
      )}
    </div>
  )
}
