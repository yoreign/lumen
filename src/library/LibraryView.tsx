import { useStudyKeys } from '../navigation/useStudyKeys'
import { afterSave } from '../drafts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  BookOpen,
  Highlighter,
  Layers,
  LibraryBig,
  PenLine,
  Play,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { useWorkspace } from '../context'
import { Highlights, type HighlightView } from './Highlights'
import { BookTile } from './BookTile'
import BookRecall from './RecallBook'
import { recallBooks } from './bookRecall'
import { PageButtons } from '../Paged'
import { dailyPlan } from '../recall/daily'
import { canPractice } from '../recall/scheduler'
import type { Store } from '../store'
import type { Book } from '../types'
import { editable } from '../utils'
import {
  bookStudy,
  defaults,
  deskPlaces,
  filteredBooks,
  formats,
  listShelves,
  orders,
  statuses,
  type Filters,
} from './shelves'
import './library.css'

const size = 24
const views = new WeakMap<
  Store,
  {
    key: unknown
    filters: Filters
    selected: string
    page: number
    count: number
    inbox?: HighlightView
  }
>()

export default function LibraryView() {
  const { id, data } = useWorkspace()
  if (id.startsWith('recall:')) {
    const book = data.books.find((b) => b.id === id.slice(7))
    if (book) return <BookRecall book={book} />
  }
  return <Books />
}

function Books() {
  const { data, go, show, write, active, store, toast, review, now, edit } = useWorkspace()
  const books = data.books
  const canRecall = useMemo(() => recallBooks(data), [books, data.notes, data.highlights, data.forecast])
  const [initial] = useState(() => {
    const view = views.get(store)
    return view && view.key === history.state?.key && view.count >= books.length ? view : undefined
  })
  const [filters, set] = useState(initial?.filters ?? defaults)
  const [which, select] = useState(initial?.selected ?? '')
  const [index, jump] = useState(initial?.page ?? 0)
  const [inbox, setInbox] = useState(initial?.inbox)
  const inboxButton = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  const search = useRef<HTMLInputElement>(null)
  const pending = useRef(initial?.selected)
  const count = useRef(books.length)
  const shelves = useMemo(() => listShelves(books), [books])
  const chosen = shelves.names.find((s) => s.key === filters.shelf)
  const list = useMemo(() => filteredBooks(books, filters), [books, filters])
  const highlightCount = useMemo(() => {
    const ids = new Set(list.map((b) => b.id))
    return data.highlights.reduce((count, h) => count + Number(ids.has(h.bookId)), 0)
  }, [list, data.highlights])
  const related = useMemo(() => bookStudy(list, data), [list, data.notes, data.cards])
  const workload = useMemo(
    () => dailyPlan(related.cards, data.logs, data.dailyNew, Math.max(now, Date.now())),
    [related, data.logs, data.dailyNew, now],
  )
  const available = related.cards.filter((c) => canPractice(c, now)).length
  const pages = Math.ceil(list.length / size)
  const selectedIndex = list.findIndex((b) => b.id === which)
  const page =
    selectedIndex >= 0 ? Math.floor(selectedIndex / size) : Math.max(0, Math.min(index, pages - 1))
  const start = page * size
  const selected = list[selectedIndex] ?? list[start]

  function change(next: Partial<Filters>) {
    set((prev) => ({ ...prev, ...next }))
    select('')
    jump(0)
  }
  function switchShelf(key: string | null) {
    change({ ...defaults, sort: filters.sort, shelf: key })
  }
  function focus(book: Book) {
    const el = document.getElementById('book-' + book.id)
    pending.current = el ? undefined : book.id
    select(book.id)
    el?.focus()
  }

  useLayoutEffect(() => {
    if (count.current < books.length) {
      change(defaults)
      setInbox(undefined)
    } else if ((filters.shelf && !chosen) || (filters.shelf === null && !shelves.unfiled))
      change({ shelf: '' })
    count.current = books.length
  }, [books, filters.shelf, chosen, shelves.unfiled])

  // Preserve just this history entry. No queries or shelf names in the URL.
  function remember(selected: string) {
    views.set(store, { key: history.state?.key, filters, selected, page, count: books.length, inbox })
  }
  function read(book: Book) {
    // Enter in the search box can navigate before a selection update renders.
    remember(book.id)
    go('reader', book.id)
  }
  function recall(book: Book) {
    if (!canRecall.has(book.id))
      return toast('Recall needs a saved note or highlight available outside any pending one-day check.')
    remember(book.id)
    go('library', 'recall:' + book.id)
  }
  useLayoutEffect(() => {
    remember(which)
    if (returning.current) {
      returning.current = false
      inboxButton.current?.focus()
    } else if (pending.current) {
      const target = document.getElementById('book-' + pending.current)
      pending.current = undefined
      if (!target) return
      target.focus({ preventScroll: true })
      // The shell resets the main scroll position when a route changes.
      // Reveal the book afterwards, unless the reader has already moved on.
      requestAnimationFrame(() => {
        if (document.activeElement !== target) return
        target.closest('article')?.scrollIntoView({ block: 'nearest' })
        target.scrollIntoView({ block: 'nearest' })
      })
    }
  })

  function organize(name = '') {
    show({ kind: 'shelf', name, onSave: switchShelf })
  }
  function study(practice: boolean) {
    if (practice ? !available : !workload.cards.length) {
      toast(
        practice
          ? 'No available cards for these books.'
          : 'No cards in the current plan for these books.',
      )
      return
    }
    review({ ids: related.cards.map((card) => card.id), practice })
  }
  function pin(book: Book) {
    if (!book.pinned && books.filter((b) => b.pinned && !b.finished).length >= deskPlaces)
      return toast('All three Desk spots are pinned. Unpin a book to make room.')
    write((d) => ({
      ...d,
      books: d.books.map((b) => (b.id === book.id ? { ...b, pinned: !b.pinned } : b)),
    }))
    afterSave(store, () => toast(book.pinned ? 'Book unpinned' : 'Pinned to Desk'))
  }

  function highlights() {
    setInbox({ index: 0, all: false, query: '' })
    document.querySelector('main')?.scrollTo(0, 0)
  }
  useStudyKeys(active && !inbox, (e) => {
    if (editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'j' || e.key === 'k') {
      const from = selectedIndex < 0 ? start - 1 : selectedIndex
      const next = list[Math.max(0, Math.min(list.length - 1, from + (e.key === 'j' ? 1 : -1)))]
      if (next) focus(next)
    } else if (e.repeat) return
    else if (e.key === '/') search.current?.focus()
    else if (e.key === 'n') edit()
    else if (e.key === 'h' && books.length) highlights()
    else if (e.key === 'Enter' && selected && !(e.target instanceof HTMLButtonElement)) read(selected)
    else if (e.key === 'b' && selected) show({ kind: 'bookNotebook', id: selected.id })
    else if (e.key === 'q' && selected) recall(selected)
    else if (e.key === 'e' && selected) show({ kind: 'bookDetails', id: selected.id })
    else if (e.key === 'p' && selected && !selected.finished) pin(selected)
    else if (e.key.toLowerCase() === 's' && books.length) {
      if (!e.shiftKey) organize()
      else if (chosen) organize(chosen.name)
    } else if (e.key === 'i') show({ kind: 'import' })
    else if (e.key === 'r' || e.key === 'R') study(e.shiftKey)
    else return
    e.preventDefault()
  })

  function remove(book: Book) {
    show({
      kind: 'confirm',
      title: 'Remove “' + book.title + '”?',
      description:
        'This deletes the book and its highlights. Notes, cards and boards keep their quoted text, but the source will no longer open.',
      label: 'Remove book',
      action: () =>
        write((d) => ({
          ...d,
          books: d.books.filter((b) => b.id !== book.id),
          highlights: d.highlights.filter((h) => h.bookId !== book.id),
        })),
    })
  }

  if (inbox)
    return (
      <Highlights
        books={list}
        filters={filters}
        shelf={chosen?.name}
        view={inbox}
        change={setInbox}
        close={() => {
          returning.current = true
          setInbox(undefined)
        }}
      />
    )

  return (
    <div className="page personal-library">
      <div className="between page-head">
        <h1>Library</h1>
        <div className="row">
          {!!books.length && (
            <button
              className="btn add-shelf"
              onClick={() => organize()}
              title="New shelf (S)"
              aria-label="New shelf"
            >
              <Plus size={16} />
              <span>New shelf</span>
            </button>
          )}
          <button className="btn primary" onClick={() => show({ kind: 'import' })}>
            <Upload size={16} />
            Import book
          </button>
        </div>
      </div>
      {!!books.length && (
        <>
          {!!shelves.names.length && (
            <ShelfBar
              shelves={shelves}
              value={filters.shelf}
              select={switchShelf}
              total={books.length}
              edit={chosen && (() => organize(chosen.name))}
            />
          )}
          <div className="library-tools">
            <label className="row field-search">
              <Search size={17} />
              <input
                id="book-query"
                ref={search}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'ArrowDown' && list[0]) {
                    e.preventDefault()
                    focus(list[0])
                  }
                  if (e.key === 'Enter' && list[0]) {
                    e.preventDefault()
                    read(list[0])
                  }
                  if (e.key === 'Escape') {
                    change({ query: '' })
                    e.currentTarget.blur()
                  }
                }}
                aria-label="Search books"
                placeholder="Find a title or author"
                value={filters.query}
                onChange={(e) => change({ query: e.target.value })}
              />
              {filters.query && (
                <button
                  className="icon-btn"
                  aria-label="Clear book search"
                  onClick={() => change({ query: '' })}
                >
                  <X size={15} />
                </button>
              )}
            </label>
            <div className="mode-switch" role="group" aria-label="Book format">
              {formats.map((f) => (
                <button
                  key={f}
                  aria-pressed={filters.format === f}
                  onClick={() => change({ format: f })}
                >
                  {f}
                </button>
              ))}
            </div>
            <select
              aria-label="Reading status"
              value={filters.status}
              onChange={(e) => change({ status: e.target.value as Filters['status'] })}
            >
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <label className="book-order">
              <ArrowDownWideNarrow size={15} />
              <select
                aria-label="Sort books"
                value={filters.sort}
                onChange={(e) => change({ sort: e.target.value as Filters['sort'] })}
              >
                {orders.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="between wrap book-counts">
            <span role="status">
              {list.length} {list.length === 1 ? 'book' : 'books'}
              {!!related.notes && (
                <>
                  {' '}
                  · {related.notes} {related.notes === 1 ? 'note' : 'notes'}
                </>
              )}
              {!!related.cards.length && (
                <>
                  {' '}
                  · {related.cards.length} {related.cards.length === 1 ? 'card' : 'cards'}
                </>
              )}
            </span>
            <div className="row wrap book-actions">
              <button
                className="inline-action"
                ref={inboxButton}
                onClick={highlights}
                title="Browse highlights from these books (H)"
              >
                <Highlighter size={15} /> Highlights {highlightCount}
              </button>
              {!!available && (
                <div className="row shelf-study" role="group" aria-label="Study these books">
                  <button
                    className="inline-action"
                    onClick={() => study(true)}
                    aria-label={
                      'Practice ' +
                      available +
                      (available === 1 ? ' card' : ' cards') +
                      ' from these books'
                    }
                    title="Practice matching books without changing the schedule (Shift + R)"
                  >
                    <Play size={14} /> Practice {available}
                  </button>
                  {!!workload.cards.length && (
                    <button
                      className="inline-action"
                      onClick={() => study(false)}
                      aria-label={
                        'Review ' +
                        workload.cards.length +
                        (workload.cards.length === 1 ? ' card' : ' cards') +
                        ' from these books'
                      }
                      title="Scheduled review from matching books (R)"
                    >
                      <Layers size={15} /> Review {workload.cards.length}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          <PageButtons
            label="books"
            page={page}
            total={pages}
            jump={(i) => {
              jump(i)
              if (list[i * size]) focus(list[i * size])
            }}
          />
        </>
      )}
      <div className="library-grid">
        {list.slice(start, start + size).map((b) => (
          <BookTile
            key={b.id}
            book={b}
            onFocus={() => select(b.id)}
            read={() => read(b)}
            recall={canRecall.has(b.id) ? () => recall(b) : undefined}
            pin={() => pin(b)}
            remove={() => remove(b)}
            switchShelf={switchShelf}
          />
        ))}
      </div>
      {!list.length && (
        <div className="empty-state panel">
          <BookOpen size={32} />
          <h2>{books.length ? 'No matching books' : 'Your library is empty'}</h2>
          <p>
            {books.length
              ? 'Try another title, format or reading status.'
              : 'Import a local PDF or EPUB to begin reading.'}
          </p>
          {!!books.length && (
            <button className="btn" onClick={() => change(defaults)}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function ShelfBar({
  shelves,
  value,
  total,
  select,
  edit,
}: {
  shelves: ReturnType<typeof listShelves>
  value: string | null
  total: number
  select: (key: string | null) => void
  edit?: () => void
}) {
  const all = [
    { key: '', name: 'All books', count: total },
    ...shelves.names,
    ...(shelves.unfiled ? [{ key: null, name: 'No shelf', count: shelves.unfiled }] : []),
  ]
  const compact = all.length > 5 || all.reduce((sum, s) => sum + s.name.length, 0) > 45
  return (
    <div className="between shelf-bar">
      <div role="group" aria-label="Shelves" className="row">
        {!compact &&
          all.map((s) => (
            <button key={s.key ?? ' '} aria-pressed={value === s.key} onClick={() => select(s.key)}>
              <span className="truncate">{s.name}</span>
              <small>{s.count}</small>
            </button>
          ))}
        <label className={compact ? 'row' : 'row compact-picker'}>
          <LibraryBig size={17} />
          <select
            aria-label="Shelf"
            value={all.findIndex((s) => s.key === value)}
            onChange={(e) => select(all[Number(e.target.value)].key)}
          >
            {all.map((s, i) => (
              <option key={s.key ?? ' '} value={i}>
                {s.name} ({s.count})
              </option>
            ))}
          </select>
        </label>
      </div>
      {edit && (
        <button
          className="icon-btn"
          aria-label="Edit shelf"
          title="Edit shelf (Shift + S)"
          onClick={edit}
        >
          <PenLine size={16} />
        </button>
      )}
    </div>
  )
}
