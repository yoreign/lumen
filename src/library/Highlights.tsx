import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Highlighter,
  Layers,
  Link2,
  List,
  PanelsTopLeft,
  PenLine,
  Pin,
  Search,
  Waves,
  X,
} from 'lucide-react'
import { BookCover } from '../Desk'
import { PageButtons, Paged } from '../Paged'
import { useWorkspace } from '../context'
import { useStudyKeys } from '../navigation/useStudyKeys'
import { passagePlace } from '../passages'
import { markColor } from '../marks'
import { fromHighlight } from '../passages'
import type { Book } from '../types'
import { editable } from '../utils'
import { entryForSource } from '../zettel/references'
import { develop } from '../zettel/roles'
import { citationIndex } from './citations'
import {
  readingOrder,
  matchingPassages,
  selection,
  type Passage,
  type HighlightView,
} from './passageList'
import { defaults, type Filters } from './shelves'
import './highlights.css'

export type { HighlightView }
const pageSize = 20

function locationLabel({ book, mark }: Passage) {
  return passagePlace(mark, book.format)
}

export function Highlights({
  books,
  filters,
  shelf,
  view,
  change,
  close,
}: {
  books: Book[]
  filters: Filters
  shelf?: string
  view: HighlightView
  change: (next: HighlightView) => void
  close: () => void
}) {
  const { data, store, active, edit, card, show, openSource, studyPassage, go } = useWorkspace()
  const { notes, cards, boards } = store.committed()
  const highlights = useMemo(() => data.highlights.filter((h) => !h.hidden), [data.highlights])
  const ordered = useMemo(
    () => readingOrder(books, highlights, citationIndex({ highlights, notes, cards, boards })),
    [books, highlights, notes, cards, boards],
  )
  // Queue advancement waits for disk. Editing a reference must instead open
  // the latest version, even if the previous save is still awaiting a retry.
  const pending = useMemo(
    () =>
      notes === data.notes && cards === data.cards && boards === data.boards
        ? undefined
        : citationIndex(data),
    [highlights, notes, cards, boards, data.notes, data.cards, data.boards],
  )
  const { matches, uncited } = useMemo(
    () => matchingPassages(ordered, view.query),
    [ordered, view.query],
  )
  const items = view.all ? matches : uncited
  const index = selection(items, view)
  const item = items[index]
  const id = item?.mark.id
  const page = Math.floor(index / pageSize)
  const [list, setList] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const article = useRef<HTMLElement>(null)
  const focus = useRef(false)
  const focusSearch = useRef(false)

  useLayoutEffect(() => {
    if (view.index !== index || view.id !== id) change({ ...view, index, id })
  }, [view, index, id, change])

  useLayoutEffect(() => {
    if (focusSearch.current) {
      focusSearch.current = false
      search.current?.focus()
    }
    const box = results.current
    const row = box?.querySelector<HTMLButtonElement>('[aria-current=true]')
    if (box && row) {
      const diff = row.getBoundingClientRect().top - box.getBoundingClientRect().top
      if (diff < 0) box.scrollTop += diff
      else if (diff + row.offsetHeight > box.clientHeight)
        box.scrollTop += diff + row.offsetHeight - box.clientHeight
    }
    if (focus.current) {
      focus.current = false
      article.current?.focus({ preventScroll: true })
      if (article.current && article.current.getBoundingClientRect().top < 0)
        document.querySelector('main')?.scrollTo(0, 0)
    }
  }, [id, list, items, view])

  function choose(next: number) {
    if (!item) return
    const pos = Math.max(0, Math.min(items.length - 1, next))
    focus.current = true
    setList(false)
    change({ ...view, index: pos, id: items[pos].mark.id })
  }
  function find() {
    if (list) search.current?.focus()
    else {
      focusSearch.current = true
      setList(true)
    }
  }
  function filter(query: string) {
    change({ query, index: 0, all: view.all })
    setList(true)
  }
  function toggle(all: boolean) {
    change({ ...view, index: 0, all })
  }
  function check() {
    if (item) openSource(fromHighlight(item.mark), 'preview')
  }
  function note() {
    if (!item) return
    const source = fromHighlight(item.mark)
    const entry = entryForSource(data, source)
    if (entry) show(develop(entry))
    else edit({ source })
  }
  function cite() {
    if (item) show({ kind: 'cite', source: fromHighlight(item.mark) })
  }
  function question() {
    if (item) card({ source: fromHighlight(item.mark), deck: item.book.title, back: item.mark.quote })
  }
  function pin() {
    if (item) show({ kind: 'pin', material: { source: fromHighlight(item.mark) } })
  }
  function flow() {
    if (item) studyPassage(fromHighlight(item.mark))
  }

  useStudyKeys(active, (e) => {
    if (editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof HTMLQuoteElement && e.key.startsWith('Arrow')) return
    if (e.key === 'j' || e.key === 'ArrowDown') choose(index + 1)
    else if (e.key === 'k' || e.key === 'ArrowUp') choose(index - 1)
    else if (e.repeat) return
    else if (e.key === '/') find()
    else if (e.key === 'h' || e.key === 'Escape') close()
    else if (!item) return
    else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) check()
    else if (e.key === 'n') note()
    else if (e.key === 'l') cite()
    else if (e.key === 'c') question()
    else if (e.key === 'p') pin()
    else if (e.shiftKey && e.key.toLowerCase() === 'f') flow()
    else return
    e.preventDefault()
  })

  const context = [
    shelf ?? (filters.shelf === null ? 'No shelf' : ''),
    filters.format !== defaults.format && filters.format,
    filters.status !== defaults.status && filters.status,
    filters.query.trim() && '“' + filters.query.trim() + '”',
  ]
    .filter(Boolean)
    .join(' · ')
  const scope =
    (context ? context + ' · ' : '') + books.length + (books.length === 1 ? ' book' : ' books')
  const example = books[0]
  return (
    <div className="page highlights-page">
      <div className="row highlights-crumb">
        <button className="inline-action" onClick={close} title="Back to books (H or Esc)">
          <ArrowLeft size={15} /> Books
        </button>
        <span aria-hidden="true">/</span>
        <span className="truncate" title={scope}>
          {scope}
        </span>
      </div>
      <div className="between wrap highlights-head">
        <h1>Highlights</h1>
        <div className="mode-switch" role="group" aria-label="Citations">
          <button aria-pressed={!view.all} onClick={() => toggle(false)}>
            No main note or flashcard <span>{uncited.length}</span>
          </button>
          <button aria-pressed={view.all} onClick={() => toggle(true)}>
            All highlights <span>{matches.length}</span>
          </button>
        </div>
      </div>
      <div className="passage-grid" data-list={list} data-compact={!!item && !list && !view.query}>
        <label className="row field-search">
          <Search size={16} />
          <input
            aria-label="Search highlights"
            ref={search}
            value={view.query}
            placeholder="Passage, book or author"
            onChange={(e) => filter(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && item) {
                e.preventDefault()
                choose(index)
                e.currentTarget.blur()
              }
              if (e.key === 'Escape') {
                e.preventDefault()
                if (view.query) filter('')
                e.currentTarget.blur()
              }
            }}
          />
          {view.query && (
            <button
              className="icon-btn"
              aria-label="Clear highlight search"
              onClick={() => {
                filter('')
                search.current?.focus()
              }}
            >
              <X size={15} />
            </button>
          )}
        </label>
        {item ? (
          <>
            <div className="between passage-nav">
              <div className="row">
                <button className="inline-action passage-toggle" onClick={() => setList(!list)}>
                  {list ? <BookOpen size={16} /> : <List size={16} />}
                  {list ? 'Passage' : 'List'}
                </button>
                <button
                  className="icon-btn passage-find"
                  aria-label="Find highlights"
                  title="Search highlights (/)"
                  onClick={find}
                >
                  <Search size={16} />
                </button>
                <span role="status">
                  {index + 1} of {items.length}
                </span>
              </div>
              <div className="row">
                <button
                  className="icon-btn"
                  aria-label="Previous highlight"
                  title="Previous highlight (K)"
                  disabled={!index}
                  onClick={() => choose(index - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  className="icon-btn"
                  aria-label="Next highlight"
                  title="Next highlight (J)"
                  disabled={index === items.length - 1}
                  onClick={() => choose(index + 1)}
                >
                  <ChevronRight size={17} />
                </button>
              </div>
            </div>
            <section aria-label="Highlight results" className="passage-results">
              <div className="passage-scroll" ref={results}>
                {items.slice(page * pageSize, (page + 1) * pageSize).map((entry, i) => (
                  <button
                    key={entry.mark.id}
                    onClick={() => choose(page * pageSize + i)}
                    aria-current={entry === item}
                    data-color={markColor(entry.mark.color)}
                    data-style={entry.mark.style}
                  >
                    <span className="row">
                      <i className="dot" />
                      <span className="truncate grow">{entry.book.title}</span>
                      {entry.cited && <Check size={13} aria-label="Cited" />}
                      <span>{locationLabel(entry)}</span>
                    </span>
                    <span>{entry.mark.quote}</span>
                  </button>
                ))}
              </div>
              <PageButtons
                label="highlights"
                page={page}
                total={Math.ceil(items.length / pageSize)}
                jump={(n) => choose(n * pageSize)}
              />
            </section>
            <article
              className="panel passage-focus"
              ref={article}
              tabIndex={-1}
              aria-label="Selected highlight"
              data-color={markColor(item.mark.color)}
              data-style={item.mark.style}
            >
              <button
                className="row passage-book"
                onClick={check}
                title="Check source without changing reading position (Enter)"
              >
                <BookCover book={item.book} />
                <span className="grow">
                  <span className="eyebrow">
                    {item.book.format} · {locationLabel(item)}
                    {item.mark.parts && ' · ' + item.mark.parts.length + ' passages'}
                    {item.mark.style && ' · Underline'}
                  </span>
                  <strong>{item.book.title}</strong>
                  {item.book.author && <span className="muted">{item.book.author}</span>}
                </span>
                <ArrowUpRight size={17} />
              </button>
              <Quote key={'quote-' + item.mark.id} text={item.mark.quote} />
              <div className="row wrap passage-actions">
                <button className="btn primary" onClick={note} title="Write a cited main note (N)">
                  <PenLine size={15} /> Create main note
                </button>
                <button className="btn" onClick={question} title="Make a cited flashcard (C)">
                  <Layers size={16} /> Create flashcard
                </button>
                <button className="btn" onClick={pin} title="Pin to Studio (P)">
                  <Pin size={15} /> Pin
                </button>
                <button className="btn" onClick={flow} title="Study in Flow (Shift + F)">
                  <Waves size={16} /> Flow
                </button>
              </div>
              <div className="between wrap passage-source">
                <button
                  className="inline-action"
                  onClick={check}
                  title="Check source without changing reading position (Enter)"
                >
                  <BookOpen size={15} /> Check source
                </button>
                <button className="inline-action" onClick={cite} title="Add a citation (L)">
                  <Link2 size={16} /> Cite in existing main note
                </button>
                <span>{item.cited ? 'Cited in your library' : 'No main note or flashcard yet'}</span>
              </div>
              {item.mark.entryId && (
                <button
                  className="inline-action"
                  onClick={() =>
                    show({ kind: 'bookNotebook', id: item.book.id, entryId: item.mark.entryId })
                  }
                >
                  <BookOpen size={15} /> Open reference entry
                </button>
              )}
              <References
                key={'links-' + item.mark.id}
                saved={item.citations}
                pending={pending?.get(item.mark.id)}
              />
            </article>
          </>
        ) : (
          <div className="panel empty-state passage-empty" role="status">
            <Highlighter size={30} />
            {!ordered.length ? (
              <>
                <h2>{example ? 'No highlights here yet' : 'No matching books'}</h2>
                <p>
                  {example
                    ? 'Select a passage in the reader and press Shift+H or choose a highlight color.'
                    : 'Adjust the filters to include more books.'}
                </p>
                {example ? (
                  <button className="btn" onClick={() => go('reader', example.id)}>
                    Open {example.title}
                  </button>
                ) : (
                  <button className="btn" onClick={close}>
                    Back to books
                  </button>
                )}
              </>
            ) : !matches.length ? (
              <>
                <h2>No matching highlights</h2>
                <p>Try another passage, title or author.</p>
                <button className="btn" onClick={() => filter('')}>
                  Clear search
                </button>
              </>
            ) : (
              <>
                <h2>Every {view.query.trim() ? 'matching ' : ''}highlight has a citation</h2>
                <p>You can still read these passages and open their main notes and flashcards.</p>
                <button className="btn" onClick={() => toggle(true)}>
                  Show all highlights
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Quote({ text }: { text: string }) {
  const node = useRef<HTMLQuoteElement>(null)
  const [expanded, expand] = useState(false)
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const block = node.current
    if (!block || expanded) return
    const measure = () => setLong(block.scrollHeight > block.clientHeight + 1)
    const observer = new ResizeObserver(measure)
    observer.observe(block)
    measure()
    return () => observer.disconnect()
  }, [expanded, text])
  return (
    <div className="passage-copy">
      <blockquote ref={node} data-expanded={expanded} tabIndex={long && !expanded ? 0 : undefined}>
        {text}
      </blockquote>
      {long && (
        <button
          className="inline-action"
          aria-expanded={expanded}
          onClick={() => {
            expand(!expanded)
            if (expanded && node.current) {
              node.current.scrollTop = 0
              node.current.scrollIntoView({ block: 'nearest' })
            }
          }}
        >
          {expanded ? 'Collapse passage' : 'Show full passage'}
        </button>
      )}
    </div>
  )
}

// Do not activate a deleted record or a citation already removed in this tab.
function linked<T extends { id: string }>(saved: T[], pending?: T[]) {
  if (!pending) return saved
  const ids = new Set(saved.map((item) => item.id))
  return pending.filter((item) => ids.has(item.id))
}

type Citations = Passage['citations']
function References({ saved, pending }: { saved: Citations; pending?: Citations }) {
  const { openNote, card, go } = useWorkspace()
  const entries = [
    ...linked(saved.notes, pending?.notes).map((n) => ({
      id: 'note-' + n.id,
      label: n.title || 'Untitled note',
      type: 'Open main note',
      icon: FileText,
      run: () => openNote(n.id),
    })),
    ...linked(saved.cards, pending?.cards).map((c) => ({
      id: 'card-' + c.id,
      label: c.front,
      type: 'Edit flashcard',
      icon: Layers,
      run: () => card(c),
    })),
    ...linked(saved.boards, pending?.boards)
      .filter((b) => !b.hidden)
      .map((b) => ({
        id: 'board-' + b.id,
        label: b.title,
        type: 'Open board',
        icon: PanelsTopLeft,
        run: () => go('studio', b.id),
      })),
  ]
  if (!entries.length) return null
  return (
    <div className="passage-refs">
      <Paged label="citations and pins" items={entries} size={6}>
        {({ id, label, type, icon: Icon, run }) => (
          <button key={id} onClick={run} title={type + ' · ' + label} aria-label={type + ' ' + label}>
            <Icon size={15} />
            <span className="truncate">{label}</span>
            <ArrowUpRight size={14} />
          </button>
        )}
      </Paged>
    </div>
  )
}
