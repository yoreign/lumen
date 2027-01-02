import { useMemo, useRef, useState } from 'react'
import { BookOpenText, ChevronRight, Flag, Search } from 'lucide-react'
import { useWorkspace } from '../context'
import { BookCover } from '../Desk'
import { normalize } from '../links'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { passagePlace } from '../passages'
import { matches } from '../reader/bookLog'
import { snippet } from '../reader/NotebookActions'
import { editable } from '../utils'
import { Paged } from '../Paged'
import { referenceBooks, usedReferenceRows } from './referenceBooks'
import { topicLine } from './topics'
import './sources.css'

export function ReferenceShelf() {
  const { active, data, go, show } = useWorkspace()
  const [query, setQuery] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState('all')
  const shelf = useMemo(
    () => referenceBooks(data).sort((a, b) => b.book.updated - a.book.updated),
    [data.books, data.notes, data.highlights],
  )
  const used = useMemo(
    () => (filter === 'open' ? usedReferenceRows(data) : null),
    [data.notes, data.highlights, data.cards, filter],
  )
  const q = normalize(query)
  const filtered = !!q || filter !== 'all'
  const groups = useMemo(() => {
    if (!filtered) return shelf
    return shelf.flatMap(({ book, entries }) => {
      const inTitle = q && normalize(book.title + ' ' + book.author).includes(q)
      const found = entries.filter((row) => {
        if (used?.(row)) return false
        const note = row.kind === 'note' ? row.note : undefined
        if (filter === 'flagged' && !note?.flagged) return false
        return inTitle || matches(row, q, book.format)
      })
      return found.length ? [{ book, entries: found }] : []
    })
  }, [shelf, filtered, filter, q, used])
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
            placeholder="Book, passage, comment or #topic…"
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
              const flags = entries.filter((n) => n.kind === 'note' && n.note.flagged).length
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
                      <Paged
                        key={filter + ':' + q}
                        label={'matching entries in ' + book.title}
                        items={entries}
                        size={12}
                      >
                        {(entry) => {
                          const note = entry.kind === 'note' ? entry.note : undefined
                          const quote = snippet(entry.source.quote, q)
                          const body = note && snippet(note.body, q)
                          const topics = note && topicLine(note.tags)
                          return (
                            <button key={entry.id} onClick={() => open(entry.id)}>
                              <small>{passagePlace(entry.source, book.format)}</small>
                              <span className="reference-preview">
                                {quote && <span className="reference-quote">{quote}</span>}
                                {body && (
                                  <span className="reference-comment">
                                    <strong>Comment · </strong>
                                    {body}
                                  </span>
                                )}
                                {topics && <span className="reference-topics">{topics}</span>}
                              </span>
                            </button>
                          )
                        }}
                      </Paged>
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
