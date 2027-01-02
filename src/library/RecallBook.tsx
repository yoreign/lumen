import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Highlighter,
  NotebookPen,
  PenLine,
  Search,
  X,
} from 'lucide-react'
import { passagePlace } from '../passages'
import { useWorkspace } from '../context'
import { discard, drafts, hold, transientOnly, type BookAttempt } from '../drafts'
import { useStudyKeys } from '../navigation/useStudyKeys'
import type { Book } from '../types'
import { editable, modifierKey, uid } from '../utils'
import {
  correction,
  filterRecall,
  identity,
  recallEntries,
  referenceIndex,
  type RecallEntry,
} from './bookRecall'
import { matches as matchesEntry } from '../reader/bookLog'
import './bookRecall.css'

function position(book: Book, entry: RecallEntry) {
  return passagePlace(entry.source, book.format, 'short')
}

function Reference({ entry, book }: { entry: RecallEntry; book: Book }) {
  return (
    <div className="recalled-source">
      <span className="eyebrow">
        {entry.kind === 'note' ? (
          <>
            <NotebookPen size={15} /> Your note
          </>
        ) : (
          <>
            <Highlighter size={15} /> Highlight
          </>
        )}
        <span>·</span> {position(book, entry)}
      </span>
      {entry.kind === 'note' && (
        <>
          <h3>{entry.title}</h3>
          {entry.note.body && <p dir="auto">{entry.note.body}</p>}
        </>
      )}
      {entry.source.quote && (
        <blockquote>
          {entry.kind === 'note' && <span className="eyebrow">Quoted passage</span>}
          <p dir="auto">{entry.source.quote}</p>
        </blockquote>
      )}
    </div>
  )
}

type State = BookAttempt & { answer: string }

function initial(bookId: string): { key: string; state: State } {
  for (const item of drafts()) {
    if (item.kind === 'note' && item.recall?.bookId === bookId)
      return { key: item.key, state: { ...item.recall, answer: item.draft.body ?? '' } }
  }
  // A submitted correction can still be waiting for a disk write. A second
  // attempt at the same book needs a separate recovery copy in this tab.
  return { key: uid(), state: { bookId, phase: 'write', query: '', answer: '' } }
}

export default function BookRecall({ book }: { book: Book }) {
  const { data, back, active, show, openSource, store, toast } = useWorkspace()
  const [{ key, state: start }] = useState(() => initial(book.id))
  const [state, set] = useState(start)
  const [transferred, transfer] = useState(false)
  const { query, answer, selected, phase } = state
  const writing = phase === 'write'
  const area = useRef<HTMLTextAreaElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const resume = useRef<HTMLButtonElement>(null)
  const { items, withheld } = useMemo(
    () => recallEntries(book, data),
    [book, data.notes, data.highlights, data.forecast],
  )
  const matches = useMemo(() => filterRecall(items, query), [items, query])
  // Locate the requested item by its original ID and check its version. A
  // removed result must never quietly turn into its neighbor in reading order.
  const index = useMemo(() => referenceIndex(matches, selected), [matches, selected])
  const current = matches[index]
  const changed = !!selected && !current
  const keepUncited = !items.length && !!answer.trim()

  function update(next: State) {
    const { answer, ...recall } = next
    if (!answer && recall.phase === 'write') discard(key)
    else hold({ key, kind: 'note', draft: { body: answer }, recall })
    set(next)
  }
  function select(item: RecallEntry | undefined, query = state.query) {
    update({ ...state, phase: 'compare', query, selected: item && identity(item) })
  }
  function filter(value: string) {
    // Clearing a search after a source disappeared is not approval to
    // redirect the pending citation to the first item.
    if (!value && changed) return update({ ...state, query: '' })
    const term = value.trim().toLowerCase()
    select(!value && current ? current : items.find((item) => matchesEntry(item, term)), value)
  }
  function leave() {
    back('library')
  }
  function finish() {
    discard(key)
    leave()
  }
  function check() {
    if (current) openSource(current.source, 'preview')
  }
  function revise() {
    if (!current && !keepUncited) return
    if (store.snapshot().data !== data) return toast('Your library changed. Check the passage again.')
    // Transfer a single tab draft. Esc in the editor can recover even the
    // initial unchanged correction, and only its durable save clears it.
    const draft = current ? correction(current, answer) : { body: answer }
    const origin =
      current && selected
        ? { bookId: book.id, selected, noteId: current.kind === 'note' ? current.id : undefined }
        : undefined
    hold({ key, kind: 'note', draft, origin })
    transfer(true)
    reopen()
  }
  function reopen() {
    show({
      kind: 'note',
      draft: {},
      resume: key,
      onCancel: () => {
        update(state)
        transfer(false)
      },
    })
  }
  useLayoutEffect(() => {
    if (!active) return
    if (transferred) {
      if (!drafts().some((d) => d.key === key)) leave()
      else resume.current?.focus()
      return
    }
    if (writing) area.current?.focus({ preventScroll: true })
    else results.current?.focus({ preventScroll: true })
  }, [writing, active, transferred])

  // The quoted passage can be below a long answer on a phone, or several
  // screens tall itself. Reveal its first line without stealing search focus.
  useLayoutEffect(() => {
    const target = results.current
    if (!active || !target || document.activeElement !== target) return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== target) return
      const top = target.getBoundingClientRect().top
      if (top < (target.closest('main')?.getBoundingClientRect().top ?? 0) || top > innerHeight - 170)
        target.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [active, writing, transferred, selected])

  useStudyKeys(active, (e) => {
    if (e.altKey || e.isComposing) return
    if (e.ctrlKey || e.metaKey) {
      if (!transferred && writing && e.key === 'Enter') {
        e.preventDefault()
        if (!e.repeat) select(items[0])
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (e.repeat) return
      if (!transferred && !writing && (query || e.target === search.current)) {
        if (query) filter('')
        results.current?.focus()
      } else leave()
      return
    }
    if (transferred) {
      if (e.key === 'n' && !editable(e.target)) {
        e.preventDefault()
        if (!e.repeat) reopen()
      }
      return
    }
    if (writing) return
    if (e.target === search.current && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      e.preventDefault()
      if (!e.repeat) results.current?.focus()
      return
    }
    if (editable(e.target)) return
    if (e.key === '/') search.current?.focus()
    else if (e.key === 'j' || e.key === 'k') {
      if (current)
        select(matches[Math.min(matches.length - 1, Math.max(0, index + (e.key === 'j' ? 1 : -1)))])
      results.current?.focus()
    } else if (e.repeat) return
    else if (e.key === 'n') revise()
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) check()
    else return
    e.preventDefault()
  })

  return (
    <div className="page book-recall">
      <div className="between wrap recall-top">
        <button className="inline-action" onClick={leave}>
          <ArrowLeft size={16} /> Back <kbd>Esc</kbd>
        </button>
        {!transferred && (
          <button className="inline-action" onClick={finish}>
            Finish without saving
          </button>
        )}
      </div>
      <header className="recall-window">
        <span className="eyebrow">
          <BookMarked size={16} /> Book recall
        </span>
        <h1>{book.title}</h1>
        <p>
          {book.author && book.author + ' · '}
          {book.format.toUpperCase()}
        </p>
      </header>
      {transferred ? (
        <div className="panel recall-paused">
          <h2>Your correction is in New</h2>
          <p>Resume to finish editing. Cancel in the editor returns to the comparison.</p>
          <button ref={resume} className="btn primary" onClick={reopen}>
            Resume main note <kbd>N</kbd>
          </button>
        </div>
      ) : (
        <>
          <h2>{writing ? 'What stayed with you?' : 'What would you change?'}</h2>
          <p className="muted recall-prompt">
            {writing
              ? 'Explain one idea from this book with a new example.'
              : 'Compare your explanation with your notes. Check the original passage before you revise.'}
          </p>
          {withheld && (
            <p className="recall-warning">
              A one-day check is open. Its note and matching passages are hidden here. Related ideas may
              give hints.
            </p>
          )}
          {writing ? (
            <div className="stack">
              <textarea
                ref={area}
                className="recall-writing"
                aria-label="Your explanation from memory"
                dir="auto"
                placeholder="From memory…"
                maxLength={12000}
                value={answer}
                onChange={(e) => update({ ...state, answer: e.currentTarget.value })}
              />
              <div className="between wrap recall-submit">
                <small role="status" className="muted">
                  {transientOnly() ? 'Temporary · lost on reload' : 'Draft in this tab only'} · Ungraded
                </small>
                <button className="btn primary" onClick={() => select(items[0])}>
                  {answer.trim() ? 'Compare' : 'I don’t recall'} <ArrowRight size={16} />{' '}
                  <kbd>{modifierKey} ↵</kbd>
                </button>
              </div>
            </div>
          ) : (
            <div className="recall-compare">
              <section className="panel recall-attempt">
                <h3 className="eyebrow">
                  <PenLine size={15} /> From memory
                </h3>
                <p dir="auto">{answer.trim() || 'I don’t recall.'}</p>
                <small className="muted">
                  {transientOnly() ? 'Temporary · lost on reload' : 'Draft in this tab only'}
                </small>
              </section>
              <section className="panel recall-saved" aria-label="Saved material">
                <div className="between recall-controls">
                  <label className="row field-search">
                    <Search size={16} />
                    <input
                      ref={search}
                      aria-label="Search saved material in this book"
                      placeholder="Find in notes and highlights"
                      value={query}
                      onChange={(e) => filter(e.currentTarget.value)}
                    />
                    {query ? (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Clear search"
                        onClick={() => {
                          filter('')
                          search.current?.focus()
                        }}
                      >
                        <X size={15} />
                      </button>
                    ) : (
                      <kbd>/</kbd>
                    )}
                  </label>
                  <nav className="row" aria-label="Browse saved material">
                    <button
                      className="icon-btn"
                      aria-label="Previous reference"
                      title="Previous (K)"
                      disabled={index < 1}
                      onClick={() => select(matches[index - 1])}
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <span aria-live="polite">
                      {current ? index + 1 + ' of ' + matches.length : matches.length + ' found'}
                      {current && (
                        <span className="sr-only">
                          {' '}
                          · {current.kind === 'note' ? current.title : 'Highlight'},{' '}
                          {position(book, current)}
                        </span>
                      )}
                    </span>
                    <button
                      className="icon-btn"
                      aria-label="Next reference"
                      title="Next (J)"
                      disabled={!current || index >= matches.length - 1}
                      onClick={() => select(matches[index + 1])}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </nav>
                </div>
                <div
                  ref={results}
                  tabIndex={0}
                  className="recall-result"
                  role="group"
                  aria-label="Reference, J and K to move"
                >
                  {current ? (
                    <Reference entry={current} book={book} />
                  ) : (
                    <div role="status" className="stack recall-empty">
                      {changed
                        ? 'Your reference changed or is unavailable. Choose again before citing it.'
                        : query
                          ? 'No saved material matches. Try another phrase.'
                          : 'No saved material is available for this book.'}
                      {keepUncited && (
                        <button className="btn" onClick={revise}>
                          Keep as an uncited main note <kbd>N</kbd>
                        </button>
                      )}
                      {!!matches.length && (
                        <button
                          className="btn"
                          onClick={() => {
                            select(matches[0])
                            results.current?.focus()
                          }}
                        >
                          Show first match
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {current && (
                  <>
                    <div className="between wrap recall-next">
                      <button className="btn" onClick={check}>
                        <BookOpen size={16} /> Open context <kbd>↵</kbd>
                      </button>
                      <button className="btn primary" onClick={revise}>
                        <NotebookPen size={16} /> Revise in a main note <kbd>N</kbd>
                      </button>
                    </div>
                    <p className="muted recall-citation">
                      Cite {position(book, current)}
                      {current.kind === 'note'
                        ? ' and link to “' + current.title + '”'
                        : ' in this book'}
                      .
                    </p>
                  </>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}
