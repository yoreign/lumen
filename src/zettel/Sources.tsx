import { useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Flag,
  Layers,
  Plus,
  Quote,
  Replace,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { byDate, useWorkspace } from '../context'
import { passagePlace } from '../passages'
import { normalize } from '../links'
import { pendingAnswer } from '../recentNotes'
import type { Note, Source } from '../types'
import {
  entryForSource,
  entrySource,
  marker,
  replaceCitation,
  sameCitation,
  sourcesOf,
} from './references'
import { topicLine } from './topics'
import './sources.css'

export function SourceLabel({ source }: { source: Source }) {
  const { data } = useWorkspace()
  const b = data.books.find((b) => b.id === source.bookId)
  return (
    <span className="source-name">
      {b?.title ?? 'Book unavailable'} · {passagePlace(source, b?.format, 'short')}
    </span>
  )
}

function EntryPicker({ choose, except }: { choose: (s: Source) => void; except: Source[] }) {
  const { data } = useWorkspace()
  const [query, setQuery] = useState('')
  const hidden = pendingAnswer(data)
  const [limit, more] = useState(8)
  const matches = useMemo(() => {
    const term = normalize(query)
    const books = new Map(data.books.map((b) => [b.id, b.title]))
    return data.notes
      .filter((n) => {
        if (
          n.role !== 'reference' ||
          !n.source ||
          n.id === hidden ||
          except.some((s) => sameCitation(s, entrySource(n)!))
        )
          return false
        return (
          !term ||
          [
            books.get(n.source.bookId),
            ...(n.source.parts ?? [n.source]).map((part) => part.page),
            n.body,
            n.source.quote,
            topicLine(n.tags),
          ]
            .join(' ')
            .toLowerCase()
            .includes(term)
        )
      })
      .sort(byDate)
  }, [query, data.notes, data.books, except, hidden])
  return (
    <div className="source-picker stack">
      <label className="row field-search">
        <Search size={15} />
        <input
          autoFocus
          value={query}
          aria-label="Find a reference entry"
          placeholder="Book, page, passage, comment or #topic…"
          onChange={(e) => {
            setQuery(e.target.value)
            more(8)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.stopPropagation()
              e.preventDefault()
              if (matches[0]) choose(entrySource(matches[0])!)
            }
          }}
        />
      </label>
      {matches.slice(0, limit).map((n) => (
        <button key={n.id} type="button" onClick={() => choose(entrySource(n)!)}>
          <span className="grow">
            <small>
              <SourceLabel source={n.source!} /> {n.flagged && <Flag size={12} />}
            </small>
            {(n.source!.quote || n.body) && <span>{n.source!.quote || n.body}</span>}
            {n.body && n.source?.quote && <small>{n.body}</small>}
            {!!n.tags.length && <small>{topicLine(n.tags)}</small>}
          </span>
          <Plus size={16} />
        </button>
      ))}
      {matches.length > limit && (
        <button type="button" className="inline-action" onClick={() => more(limit + 16)}>
          Show more
        </button>
      )}
      {!matches.length && (
        <small role="status">
          {query
            ? 'No matching entries.'
            : 'Highlight a passage or add a comment in a book to make another source available.'}
        </small>
      )}
    </div>
  )
}

export function SourceEditor({
  sources,
  body,
  update,
  insert,
  preview,
}: {
  sources: Source[]
  body: string
  update: (sources: Source[], body: string) => void
  insert: (index: number) => void
  preview: boolean
}) {
  const { data } = useWorkspace()
  const [pick, setPick] = useState<number>()
  const [remove, confirm] = useState<number>()
  const add = useRef<HTMLButtonElement>(null)
  function choose(next: Source) {
    if (pick === -1) update([...sources, next], body)
    else if (pick !== undefined) {
      const changed = replaceCitation({ body, sources }, pick, next)
      update(sourcesOf(changed), changed.body)
    }
    setPick(undefined)
    add.current?.focus({ preventScroll: true })
  }
  return (
    <section
      className="source-editor stack"
      aria-label="Sources"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && (pick !== undefined || remove !== undefined)) {
          e.stopPropagation()
          e.preventDefault()
          setPick(undefined)
          confirm(undefined)
          add.current?.focus()
        }
      }}
    >
      <div className="between wrap">
        <strong className="row">
          <BookOpen size={16} /> Sources{sources.length ? ' · ' + sources.length : ''}
        </strong>
        <button
          type="button"
          className="inline-action"
          ref={add}
          onClick={() => {
            setPick(pick === -1 ? undefined : -1)
            confirm(undefined)
          }}
          aria-expanded={pick === -1}
        >
          {pick === -1 ? (
            <>
              <X size={14} /> Close
            </>
          ) : (
            <>
              <Plus size={14} /> Add source
            </>
          )}
        </button>
      </div>
      {pick === -1 && <EntryPicker choose={choose} except={sources} />}
      {sources.map((source, i) => {
        const note = entryForSource(data, source)
        const uses = [...body.matchAll(marker)].filter((m) => Number(m[1]) === i + 1).length
        return (
          <div className="source-edit" key={source.entryId ?? source.highlightId ?? i}>
            <div className="source-edit-line">
              <span className="source-num">{i + 1}</span>
              <details>
                <summary>
                  <SourceLabel source={source} /> <ChevronDown size={13} />
                </summary>
                {source.quote && <blockquote>{source.quote}</blockquote>}
                {note?.body && <p>{note.body}</p>}
              </details>
              <div className="row">
                <button
                  type="button"
                  className="inline-action"
                  disabled={preview}
                  aria-label={'Cite source ' + (i + 1)}
                  title="Insert a marker at the cursor"
                  onClick={() => insert(i)}
                >
                  <Quote size={13} /> Cite
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Replace source"
                  aria-label={'Replace source ' + (i + 1)}
                  onClick={() => {
                    confirm(undefined)
                    setPick(pick === i ? undefined : i)
                  }}
                >
                  <Replace size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Remove source"
                  aria-label={'Remove source ' + (i + 1)}
                  onClick={() => {
                    setPick(undefined)
                    confirm(i)
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            <p className="source-snippet">{source.quote || note?.body || 'Page comment'}</p>
            {pick === i && (
              <>
                <p>
                  Replace this source
                  {uses ? ' and ' + uses + ' inline ' + (uses === 1 ? 'citation' : 'citations') : ''}.
                  Other sources stay unchanged.
                </p>
                <EntryPicker choose={choose} except={[source]} />
              </>
            )}
            {remove === i && (
              <div className="stack source-confirm">
                <p>
                  Remove this source
                  {uses
                    ? ' and ' + uses + ' inline ' + (uses === 1 ? 'citation' : 'citations')
                    : ''}{' '}
                  from the draft? Your writing and the reference entry stay intact.
                </p>
                <div className="row wrap">
                  <button type="button" className="btn small-btn" onClick={() => confirm(undefined)}>
                    Keep source
                  </button>
                  <button
                    type="button"
                    className="btn small-btn"
                    onClick={() => {
                      const next = replaceCitation({ sources, body }, i)
                      update(sourcesOf(next), next.body)
                      confirm(undefined)
                      add.current?.focus({ preventScroll: true })
                    }}
                  >
                    Remove from draft
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

export function NoteSources({ note }: { note: Note }) {
  const { data, card, show, openSource } = useWorkspace()
  const list = sourcesOf(note)
  if (!list.length) return null
  return (
    <section className="note-sources stack" aria-label="Sources">
      <h3>Sources</h3>
      {list.map((source, i) => {
        const entry = entryForSource(data, source)
        return (
          <div
            className="source-details"
            key={source.entryId ?? i}
            id={'source-' + (i + 1)}
            tabIndex={-1}
          >
            <div className="row">
              <span className="source-num">{i + 1}</span>
              {data.books.some((b) => b.id === source.bookId) ? (
                <button type="button" className="inline-action" onClick={() => openSource(source)}>
                  <SourceLabel source={source} />
                  <ArrowUpRight size={14} />
                </button>
              ) : (
                <SourceLabel source={source} />
              )}
            </div>
            {source.quote && <blockquote>{source.quote}</blockquote>}
            {entry?.body && <p>{entry.body}</p>}
            <div className="row wrap">
              {entry && data.books.some((b) => b.id === source.bookId) && (
                <button
                  className="inline-action"
                  onClick={() => show({ kind: 'bookNotebook', id: source.bookId, entryId: entry.id })}
                >
                  <BookOpen size={14} /> Open reference entry
                </button>
              )}
              <button
                className="inline-action"
                onClick={() => card({ noteId: note.id, source, deck: note.tags[0] })}
              >
                <Layers size={14} /> Create flashcard from source
              </button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
