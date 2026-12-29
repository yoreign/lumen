import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Highlighter,
  Layers,
  NotebookPen,
  Play,
  Search,
} from 'lucide-react'
import { BookCover } from '../Desk'
import { relative, useWorkspace } from '../context'
import { recallBooks } from '../library/bookRecall'
import { MathText } from '../math/MathText'
import FigureView from '../recall/FigureView'
import { canPractice, intervalLabel, isDue } from '../recall/scheduler'
import type { Book } from '../types'
import { bookEntries, downloadLog, matches, type Entry } from './bookLog'
import { NotebookActions, NoteRoleBadge, rowShortcut, snippet } from './NotebookActions'

const pageSize = 24
const filters = ['all', 'highlight', 'note', 'bookmark', 'card'] as const
type Filter = (typeof filters)[number]
const names = {
  all: 'All',
  highlight: 'Highlights',
  note: 'Notes',
  bookmark: 'Bookmarks',
  card: 'Cards',
}
const icons = { highlight: Highlighter, note: FileText, bookmark: Bookmark, card: Layers }
const hints = {
  all: 'Select text to highlight a passage, save a note or make a card. Press B in the reader to mark your place.',
  highlight: 'Select a passage and press H. Your highlights will appear here in reading order.',
  bookmark: 'Press B while reading to save a position. Rename it from the reader’s bookmarks list.',
  note: 'Press M while reading to write a note beside the text, then save it to see it here.',
  card: 'Select text and press C to make a card, or press I on a PDF page to capture a diagram.',
}

function metadata(entry: Entry, now: number) {
  if (entry.kind === 'note') return relative(entry.note.updated, now)
  if (entry.kind === 'bookmark') return Math.round((entry.source.fraction ?? 0) * 100) + '%'
  if (entry.kind === 'highlight') return ''
  const { card } = entry
  if (card.suspended) return 'Suspended'
  if (!canPractice(card, now)) return 'Buried'
  return isDue(card, now) ? 'Due now' : 'Due in ' + intervalLabel(card.due - now)
}

function NotebookItem({
  entry,
  bookTitle,
  place,
  term,
  now,
}: {
  entry: Entry
  bookTitle: string
  place: string
  term: string
  now: number
}) {
  const { openNote, openSource, card, store } = useWorkspace()
  const [revealed, reveal] = useState(false)
  const Icon = icons[entry.kind]
  const title = revealed ? entry.title : snippet(entry.title, term)
  const isCard = entry.kind === 'card'
  const isNote = entry.kind === 'note'
  const source = () => openSource(entry.source)
  const detail = isNote
    ? snippet(
        term && entry.source.quote.toLowerCase().includes(term)
          ? entry.source.quote
          : entry.note.body || entry.source.quote,
        term,
      )
    : ''
  const status = metadata(entry, now)
  return (
    <li
      className="bn-row"
      onKeyDown={rowShortcut}
      data-kind={entry.kind}
      data-color={entry.kind === 'highlight' ? entry.color : undefined}
    >
      <span className="bn-symbol">
        <Icon size={16} />
      </span>
      <div className="grow">
        <div className="bn-meta">
          {isNote ? <NoteRoleBadge note={entry.note} /> : <span>{names[entry.kind].slice(0, -1)}</span>}
          {status && <span>· {status}</span>}
          {isNote || isCard ? (
            <button onClick={source} title="Open source">
              {place} <ArrowUpRight size={13} />
            </button>
          ) : (
            <span className="bn-place">{place}</span>
          )}
        </div>
        <button
          className="bn-main"
          data-bn-open
          onClick={isCard ? () => reveal(!revealed) : isNote ? () => openNote(entry.id) : source}
          aria-expanded={isCard ? revealed : undefined}
          title={
            isCard ? (revealed ? 'Hide answer' : 'Show answer') : isNote ? 'Open note' : 'Open source'
          }
        >
          <span className="grow">
            <span className="bn-title">
              {isCard ? <MathText text={title} compact={!revealed} /> : title}
            </span>
            {detail && <span className="bn-detail">{detail}</span>}
          </span>
          {isCard ? <ChevronDown size={15} /> : !isNote && <ArrowUpRight size={15} />}
        </button>
        {(isNote || entry.kind === 'highlight') && (
          <NotebookActions
            bookTitle={bookTitle}
            source={entry.source}
            note={isNote ? entry.note : undefined}
          />
        )}
        {isCard && revealed && (
          <div className="bn-answer">
            {entry.card.figure && (
              <FigureView figure={entry.card.figure} getBlob={store.getBlob} revealed />
            )}
            <p>
              <MathText text={entry.card.back} />
            </p>
            <button className="inline-action" onClick={() => card(entry.card)}>
              Edit card
            </button>
          </div>
        )}
      </div>
    </li>
  )
}

function Notebook({ book }: { book: Book }) {
  const { data, go, review, now: tick } = useWorkspace()
  const { notes, cards, highlights } = data
  const canRecall = useMemo(
    () => recallBooks(data).has(book.id),
    [book.id, data.books, notes, highlights, data.forecast],
  )
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const jump = useRef<'first' | 'last' | null>(null)
  const [query, search] = useState('')
  const [filter, choose] = useState<Filter>('all')
  const [requestedPage, flip] = useState(0)
  const term = query.trim().toLowerCase()
  const entries = useMemo(
    () => bookEntries(book, { notes, cards, highlights }),
    [book, notes, cards, highlights],
  )
  const { results, counts } = useMemo(() => {
    const counts = { all: 0, highlight: 0, note: 0, bookmark: 0, card: 0 }
    const results = entries.filter((item) => {
      if (!matches(item, term)) return false
      counts.all++
      counts[item.kind]++
      return filter === 'all' || filter === item.kind
    })
    return { results, counts }
  }, [entries, term, filter])
  // Another tab can remove the final page while this notebook is open.
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(results.length / pageSize) - 1))
  const start = page * pageSize
  const visible = results.slice(start, start + pageSize)
  const now = Math.max(tick, Date.now())
  const due: string[] = []
  const practice: string[] = []
  for (const item of results) {
    if (item.kind !== 'card') continue
    if (isDue(item.card, now)) due.push(item.id)
    if (canPractice(item.card, now)) practice.push(item.id)
  }
  function read() {
    go('reader', book.id)
  }
  function reset() {
    search('')
    choose('all')
    flip(0)
    input.current?.focus()
  }
  useLayoutEffect(() => {
    if (!list.current) return
    list.current.scrollTop = 0
    if (jump.current) {
      const row =
        jump.current === 'last' ? list.current.lastElementChild : list.current.firstElementChild
      row?.querySelector<HTMLButtonElement>('[data-bn-open]')?.focus()
      jump.current = null
    }
  }, [page, filter, term])

  function move(event: KeyboardEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.nativeEvent.isComposing
    )
      return
    const target = event.target
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      search('')
      flip(0)
      input.current?.focus()
      return
    }
    if (event.key === '/' && target !== input.current) {
      event.preventDefault()
      input.current?.focus()
      return
    }
    if (!list.current) return
    const options = [...list.current.querySelectorAll<HTMLButtonElement>('[data-bn-open]')]
    const row = target instanceof Element && target.closest('.bn-row')
    const i = options.findIndex((b) => row && row.contains(b))
    if (target !== input.current && i < 0) return
    const key = event.key
    if (target === input.current && key === 'Enter' && options.length) {
      event.preventDefault()
      options[0].focus()
      options[0].click()
    } else if (key === 'ArrowDown' || (i >= 0 && key === 'j')) {
      event.preventDefault()
      if (i + 1 === options.length && start + pageSize < results.length) {
        jump.current = 'first'
        flip(page + 1)
      } else options[i + 1]?.focus()
    } else if (key === 'ArrowUp' || (i >= 0 && key === 'k')) {
      event.preventDefault()
      if (i === 0 && page) {
        jump.current = 'last'
        flip(page - 1)
      } else if (i === 0) input.current?.focus()
      else options[i < 0 ? options.length - 1 : i - 1]?.focus()
    }
  }
  const total = entries.length
  const place = book.format === 'pdf' ? 'Page ' : 'Section '
  const exportable = entries.some((row) => row.kind !== 'card')
  return (
    <section className="book-notebook" aria-label="Book notebook" data-tall={total > 4} onKeyDown={move}>
      <header className="bn-header">
        <BookCover book={book} />
        <div className="grow">
          <div className="eyebrow">Book notebook</div>
          <h2
            tabIndex={-1}
            data-initial-focus={window.matchMedia('(pointer: coarse)').matches ? true : undefined}
          >
            {book.title}
          </h2>
          {book.author && <p className="truncate">{book.author}</p>}
        </div>
      </header>
      {!!total && (
        <>
          <div className="bn-search row">
            <label className="field-search row grow">
              <Search size={16} />
              <input
                ref={input}
                type="search"
                aria-label="Search book notebook"
                placeholder="Search notebook"
                aria-description="Down arrow enters the results. Enter opens the first result."
                maxLength={180}
                value={query}
                onChange={(event) => {
                  search(event.target.value)
                  flip(0)
                }}
              />
            </label>
            {exportable && (
              <button
                className="btn"
                title="Download all highlights, notes and bookmarks as Markdown"
                aria-label="Download reading log"
                onClick={() => downloadLog(book, entries)}
              >
                <Download size={16} />
                <span>Reading log</span>
              </button>
            )}
          </div>
          <div role="group" className="bn-filters" aria-label="Filter notebook">
            {filters.map((name) => (
              <button
                key={name}
                aria-pressed={filter === name}
                onClick={() => {
                  choose(name)
                  flip(0)
                }}
              >
                {names[name]} <span>{counts[name]}</span>
              </button>
            ))}
          </div>
          <span className="bn-sr" role="status">
            {results.length} {results.length === 1 ? 'item' : 'items'}
          </span>
        </>
      )}
      {results.length > pageSize && (
        <nav className="bn-pager" aria-label="Notebook results">
          <button
            className="icon-btn"
            aria-label="Previous results"
            disabled={!page}
            onClick={() => flip(page - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            {start + 1}–{start + visible.length} of {results.length}
          </span>
          <button
            className="icon-btn"
            aria-label="Next results"
            disabled={start + pageSize >= results.length}
            onClick={() => flip(page + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </nav>
      )}
      {visible.length ? (
        <ul className="bn-list" ref={list} aria-label="Notebook items">
          {visible.map((item) => (
            <NotebookItem
              key={item.kind + '-' + item.id}
              entry={item}
              bookTitle={book.title}
              place={place + item.source.page}
              term={term}
              now={now}
            />
          ))}
        </ul>
      ) : (
        <div className="bn-empty">
          {term ? <Search size={23} /> : <NotebookPen size={23} />}
          <h3>
            {term
              ? 'No matches'
              : total
                ? 'No ' + names[filter].toLowerCase() + ' yet'
                : 'Start a notebook as you read'}
          </h3>
          <p>{term ? 'Try fewer words or search all saved items.' : hints[filter]}</p>
          {term && (
            <button className="btn" onClick={reset}>
              Clear filters
            </button>
          )}
          {!total && (
            <button className="btn primary" onClick={read}>
              <BookOpen size={16} />
              Open book
            </button>
          )}
        </div>
      )}
      {!!total && (
        <footer className="bn-footer">
          <div className="bn-book-links">
            <button className="inline-action" onClick={read}>
              <BookOpen size={16} />
              Read book
            </button>
            {canRecall && (
              <button
                className="inline-action"
                title="Recall the book from memory, then compare with your notes and highlights"
                onClick={() => go('library', 'recall:' + book.id)}
              >
                <Brain size={16} /> Recall book
              </button>
            )}
          </div>
          {!!practice.length && (
            <button
              className="btn"
              title="Practice matching cards without changing their schedule"
              onClick={() => review({ ids: practice, practice: true })}
            >
              Practice {practice.length}
            </button>
          )}
          {!!due.length && (
            <button
              className="btn primary"
              title="Review matching cards that are due"
              onClick={() => review({ ids: due })}
            >
              <Play size={14} />
              Review {due.length} due
            </button>
          )}
        </footer>
      )}
    </section>
  )
}

export default function BookNotebook({ id }: { id: string }) {
  const { data } = useWorkspace()
  const book = data.books.find((b) => b.id === id)
  return book ? <Notebook book={book} /> : <p role="alert">This book is no longer in your library.</p>
}
