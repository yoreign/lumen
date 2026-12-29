import {
  ArrowRight,
  CalendarDays,
  Compass,
  ChevronDown,
  ChevronRight,
  FileText,
  Layers,
  Plus,
  Upload,
  BookOpen,
  NotebookText,
  Download,
  Trash2,
  Search,
  PenLine,
} from 'lucide-react'
import { starterOnly } from './seed'
import { laterToday, shortTime, minutes } from './planning'
import { useMemo, useState, useEffect } from 'react'
import type { Book, Note } from './types'
import { byDate, color, relative, useWorkspace, replace } from './context'
import { editable } from './utils'
import './desk.css'
import { MiniMap } from './MiniMap'
import { download } from './utils'

export function BookCover({ book }: { book: Book }) {
  return (
    <span className="book-cover">
      {book.cover ? (
        <img alt="" src={book.cover} />
      ) : (
        <span>
          <BookOpen size={21} />
          {book.title.slice(0, 55)}
        </span>
      )}
    </span>
  )
}
const progress = (b: Book) => Math.min(100, Math.round((100 * (b.page - 1 + b.fraction)) / b.pages))

function ReadCard({ book: b }: { book: Book }) {
  const { go } = useWorkspace()
  const percent = progress(b)
  return (
    <button className="read-card panel" onClick={() => go('reader', b.id)}>
      <BookCover book={b} />
      <span className="read-info grow">
        <strong>{b.title}</strong>
        <span className="read-author truncate">{b.author}</span>
        <span className="read-progress">
          <span style={{ width: percent + '%' }} />
        </span>
        <span className="between">
          <span>{percent}%</span>
          <span>{b.format.toUpperCase()}</span>
        </span>
      </span>
    </button>
  )
}

export function Tag({ name }: { name: string }) {
  return (
    <span
      className="topic-badge truncate"
      style={{
        background: 'color-mix(in srgb,' + color(name) + ' 10%, var(--paper))',
        color: 'color-mix(in srgb,' + color(name) + ' 66%,light-dark(black,white))',
      }}
    >
      {name}
    </span>
  )
}

export function NoteRow({ n }: { n: Note }) {
  const { openNote, now } = useWorkspace()
  return (
    <button className="note-row" onClick={() => openNote(n.id)}>
      <FileText size={17} />
      <span className="grow truncate">{n.title}</span>
      {n.tags[0] && <Tag name={n.tags[0]} />}
      <span className="note-ago">{relative(n.updated, now)}</span>
    </button>
  )
}

export default function Desk({ start }: { start: () => void }) {
  const {
    data,
    go,
    guidePractice,
    plan: { cards: due, reserve },
    show,
    edit,
    now,
  } = useWorkspace()
  const books = data.books.slice().sort(byDate).slice(0, 3)
  const notes = data.notes.slice().sort(byDate).slice(0, 5)
  const count = due.length
  const later = useMemo(() => (!count ? laterToday(data.cards, now) : null), [data.cards, count, now])
  const decks = new Set(due.map((c) => c.deck)).size
  const date = new Date(now)
  return (
    <div className="page desk">
      <div className="between today-line">
        <div className="desk-heading row">
          <h1>Today</h1>
          {!guidePractice && starterOnly(data) && (
            <button
              className="example-guide"
              onClick={() => go('tour')}
              title="Explore the four study modes (G T)"
            >
              <Compass size={16} />
              Example library <span>·</span> <strong>Take a tour</strong> <ArrowRight size={14} />
            </button>
          )}
        </div>
        <span className="row">
          <CalendarDays size={16} />
          {date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
        </span>
      </div>
      {guidePractice ? (
        <section className="hero">
          <div className="eyebrow row">
            <Layers size={17} />
            Guided practice
          </div>
          <h2>
            {guidePractice.count
              ? guidePractice.count === 1
                ? 'Practice one card'
                : 'Practice ' + guidePractice.count + ' cards'
              : 'Ask a question'}
          </h2>
          <p>
            <span className="truncate" title={guidePractice.title}>
              {guidePractice.title}
            </span>
          </p>
          <button className="btn primary" onClick={start}>
            {guidePractice.count ? 'Try practice' : 'Make a card'}
            <ArrowRight size={17} />
            <kbd aria-hidden="true">Space</kbd>
          </button>
        </section>
      ) : (
        <section className="hero">
          <button
            className="eyebrow desk-plan"
            title="Daily review plan (D)"
            aria-label="Daily review plan"
            aria-keyshortcuts="D"
            onClick={() => show({ kind: 'plan' })}
          >
            <Layers size={17} />
            Daily review <ChevronDown size={15} />
          </button>
          <h2>
            {count
              ? count + ' ' + (count === 1 ? 'card' : 'cards') + ' to review'
              : data.cards.length
                ? later?.count
                  ? 'Caught up for now'
                  : reserve
                    ? 'Daily plan complete'
                    : 'All caught up'
                : 'Build your first deck'}
          </h2>
          <p>
            {count ? (
              <>
                {decks} {decks === 1 ? 'deck' : 'decks'} <i /> About {minutes(count)}
                {!!reserve && (
                  <button className="desk-reserve" onClick={() => show({ kind: 'plan' })}>
                    {reserve.toLocaleString()} in reserve
                  </button>
                )}
              </>
            ) : data.cards.length ? (
              later?.count ? (
                <>
                  {later.count} due later today <i /> Next at {shortTime(later.first)}
                </>
              ) : reserve ? (
                <button className="desk-reserve" onClick={() => show({ kind: 'plan' })}>
                  {reserve.toLocaleString()} new {reserve === 1 ? 'card' : 'cards'} in reserve
                </button>
              ) : (
                'No cards due right now.'
              )
            ) : (
              'Turn an idea into a question.'
            )}
          </p>
          <button className="btn primary" onClick={start}>
            {count ? 'Start review' : 'Flashcards'} <ArrowRight size={17} />
            {!!count && <kbd>Space</kbd>}
          </button>
        </section>
      )}
      <section className="reading">
        <div className="between section-title">
          <h2>{books.length ? 'Continue reading' : 'Start reading'}</h2>
          <button className="inline-action" onClick={() => go('library')}>
            View library <ArrowRight size={15} />
          </button>
        </div>
        <div className="reading-grid">
          {books.map((b) => (
            <ReadCard key={b.id} book={b} />
          ))}
          {books.length < 3 && (
            <button className="import-tile" onClick={() => show({ kind: 'import' })}>
              <Upload size={18} />
              Import PDF or EPUB
            </button>
          )}
        </div>
      </section>
      <div className="desk-bottom">
        <section className="desk-notes">
          <div className="between section-title">
            <h2>Recent notes</h2>
            <button className="inline-action" onClick={() => go('notes')}>
              View all <ArrowRight size={15} />
            </button>
          </div>
          <div className="panel note-rows">
            {notes.map((n) => (
              <NoteRow key={n.id} n={n} />
            ))}
            {!notes.length && (
              <div className="empty-state">
                <button className="btn" onClick={() => edit()}>
                  <Plus size={16} />
                  New note
                </button>
              </div>
            )}
          </div>
        </section>
        <section className="desk-map">
          <div className="between section-title">
            <h2>Mind map</h2>
            <button className="inline-action" onClick={() => go('atlas')}>
              Open Atlas <ArrowRight size={15} />
            </button>
          </div>
          <div className="panel map-preview">
            <MiniMap notes={data.notes} />
            <button
              style={{ position: 'absolute', inset: 0 }}
              aria-label="Explore mind map"
              onClick={() => go('atlas')}
            />
          </div>
        </section>
      </div>
    </div>
  )
}

export function LibraryView() {
  const { data, go, show, write, active, store, toast } = useWorkspace()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [which, setWhich] = useState(-1)
  const [renaming, setRenaming] = useState('')
  const list = data.books
    .slice()
    .sort(byDate)
    .filter(
      (b) =>
        (filter === 'All' || filter === b.format.toUpperCase()) &&
        [b.author, b.title].join(' ').toLowerCase().includes(search.toLowerCase()),
    )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!active || editable(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        document.querySelector<HTMLInputElement>('#book-query')?.focus()
      } else if (e.key === 'j' || e.key === 'k') {
        e.preventDefault()
        const idx = Math.max(0, Math.min(list.length - 1, which + (e.key === 'j' ? 1 : -1)))
        setWhich(idx)
        document.getElementById('book-' + idx)?.focus()
      } else if (e.key === 'Enter' && list[which] && !(e.target instanceof HTMLButtonElement))
        go('reader', list[which].id)
      else if (e.key === 'b' && list.length)
        show({ kind: 'bookNotebook', id: (list[which] ?? list[0]).id })
      else if (e.key === 'i') show({ kind: 'import' })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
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
  return (
    <div className="page">
      <div className="between page-head">
        <h1>Library</h1>
        <button className="btn primary" onClick={() => show({ kind: 'import' })}>
          <Upload size={16} />
          Import book
        </button>
      </div>
      <div className="between wrap library-tools">
        <label className="row field-search">
          <Search size={17} />
          <input
            id="book-query"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && list[0]) {
                e.preventDefault()
                go('reader', list[0].id)
              }
              if (e.key === 'Escape') {
                setSearch('')
                e.currentTarget.blur()
              }
            }}
            aria-label="Search books"
            placeholder="Find a title or author"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setWhich(-1)
            }}
          />
        </label>
        <div className="mode-switch">
          {['All', 'PDF', 'EPUB'].map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f)
                setWhich(-1)
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="library-grid">
        {list.map((b, i) => (
          <article className="panel library-book" key={b.id}>
            {renaming === b.id ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const fd = new FormData(e.currentTarget)
                  const title = String(fd.get('title')).trim()
                  const author = String(fd.get('author')).trim()
                  if (title) {
                    write((d) => ({ ...d, books: replace(d.books, { ...b, title, author }) }))
                    setRenaming('')
                  }
                }}
              >
                <input autoFocus aria-label="Title" name="title" defaultValue={b.title} required />
                <input aria-label="Author" name="author" defaultValue={b.author} />
                <div className="row">
                  <button className="btn primary">Save</button>
                  <button className="btn" type="button" onClick={() => setRenaming('')}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <button
                  className="library-open"
                  id={'book-' + i}
                  onFocus={() => setWhich(i)}
                  onClick={() => go('reader', b.id)}
                >
                  <BookCover book={b} />
                  <span className="grow stack">
                    <span className="eyebrow">
                      {b.format} · {b.pages} {b.format === 'pdf' ? 'pages' : 'sections'}
                    </span>
                    <strong>{b.title}</strong>
                    <span className="muted">{b.author}</span>
                    <span className="read-progress">
                      <span style={{ width: progress(b) + '%' }} />
                    </span>
                    <span className="muted">{progress(b)}% read</span>
                  </span>
                </button>
                <div className="between library-actions">
                  <button className="inline-action" onClick={() => go('reader', b.id)}>
                    {progress(b) ? 'Continue' : 'Start reading'} <ChevronRight size={15} />
                  </button>
                  <span className="row">
                    <button
                      className="icon-btn"
                      title="Book notebook (B)"
                      aria-label={'Book notebook for ' + b.title}
                      onClick={() => show({ kind: 'bookNotebook', id: b.id })}
                    >
                      <NotebookText size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={'Edit ' + b.title}
                      title="Edit details"
                      onClick={() => setRenaming(b.id)}
                    >
                      <PenLine size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={'Download ' + b.title}
                      title="Download book"
                      onClick={async () => {
                        try {
                          download(await store.getBlob(b.id), b.title + '.' + b.format)
                        } catch {
                          toast('Unable to download this book.')
                        }
                      }}
                    >
                      <Download size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={'Remove ' + b.title}
                      title="Remove book"
                      onClick={() => remove(b)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
      {!list.length && (
        <div className="empty-state panel">
          <BookOpen size={32} />
          <h2>{data.books.length ? 'No matching books' : 'Your library is empty'}</h2>
          <p>
            {data.books.length
              ? 'Try another title or format.'
              : 'Import a local PDF or EPUB to begin reading.'}
          </p>
        </div>
      )}
    </div>
  )
}
