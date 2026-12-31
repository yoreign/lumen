import { latest } from './recentNotes'
import { useVisibility } from './assistant/visibility'
import { assetUrl, trial } from './edition'
import {
  ArrowRight,
  CalendarDays,
  Compass,
  ChevronDown,
  FileText,
  Inbox,
  Layers,
  Moon,
  PenLine,
  Plus,
  Pin,
  Route,
  Upload,
  BookOpen,
} from 'lucide-react'
import { starterOnly } from './seed'
import { newExampleCount } from './recall/scheduler'
import { laterToday, shortTime, minutes } from './planning'
import { useId, useMemo } from 'react'
import type { Book, Note } from './types'
import { color, relative, useWorkspace } from './context'
import { deskBooks, progress } from './library/shelves'
import './desk.css'
import { Reminder } from './forecast/Reminder'
import { MiniMap } from './MiniMap'
import { openExample, useHomeMap } from './maps/home'
import { exampleTitle, exampleTrainId } from './maps/example'
import { mapLabel } from './maps/workspace'
import { useTour } from './tour/run'
import { inInbox, jot, noteLabel, roleNames, roleOf } from './zettel/roles'
import { flowProgress } from './flowSession'

function ContinueStudy() {
  const w = useWorkspace()
  const { board, sample } = useHomeMap()
  const { follow } = useTour()
  const inbox = useMemo(() => w.data.notes.filter(inInbox).length, [w.data.notes])
  const progress = flowProgress(w.data.flow)
  if (!board && !sample && !inbox && !progress) return null
  function primaryAction() {
    if (board)
      return {
        icon: Route,
        label: board.hidden ? 'Writing from memory' : mapLabel(board.structure.kind),
        title: board.title,
        action: board.hidden ? 'Resume in Studio' : 'Open map',
        open: () => w.go(board.hidden ? 'studio' : 'maps', board.id),
      }
    // An in-progress answer takes precedence over the invitation to try a sample.
    if (progress)
      return {
        icon: Moon,
        label: 'Individual Flow',
        title: progress,
        action: 'Resume Flow',
        open: () => w.go('flow'),
      }
    if (sample)
      return {
        icon: Route,
        label: 'Sample structure note',
        title: exampleTitle,
        action: 'Add sample structure note',
        open: () => {
          follow({ board: exampleTrainId })
          openExample(w)
        },
      }
    return {
      icon: Inbox,
      label: 'Inbox',
      title: inbox === 1 ? 'One item in your Inbox' : inbox.toLocaleString() + ' items in your Inbox',
      action: 'Open Inbox',
      open: () => w.go('notes', 'inbox:'),
    }
  }
  const { icon: Icon, label, title, action, open } = primaryAction()
  return (
    <section className="desk-thread" aria-label="Continue thinking">
      <button className="thread-map" onClick={open}>
        <span className="thread-icon">
          <Icon size={19} />
        </span>
        <span className="thread-copy">
          <span>{label}</span>
          <strong className="truncate">{title}</strong>
        </span>
        <span className="thread-action">
          {action} <ArrowRight size={15} />
        </span>
      </button>
      {board && !board.hidden && (
        <button className="inline-action thread-extra" onClick={() => w.go('studio', board.id)}>
          <PenLine size={15} />
          {board.resultId
            ? 'Open in Studio'
            : board.draft.trim()
              ? 'Continue Studio draft'
              : 'Write in Studio'}
        </button>
      )}
      {board && progress && (
        <button
          className="inline-action thread-extra thread-flow"
          title="Resume individual Flow (G F)"
          onClick={() => w.go('flow')}
        >
          <Moon size={15} /> Resume Flow <b>{progress}</b>
        </button>
      )}
      {!!inbox && (board || sample || progress) && (
        <button
          className="inline-action thread-extra"
          onClick={() => w.go('notes', 'inbox:')}
          title="Open your inbox (G I)"
        >
          <Inbox size={15} /> Inbox <b>{inbox.toLocaleString()}</b>
        </button>
      )}
    </section>
  )
}

export function BookCover({ book }: { book: Book }) {
  return (
    <span className="book-cover">
      {book.cover ? (
        <img alt="" src={assetUrl(book.cover)} />
      ) : (
        <span>
          <BookOpen size={21} />
          {book.title.slice(0, 55)}
        </span>
      )}
    </span>
  )
}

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
          <span className="row">
            {b.pinned && <Pin size={13} aria-label="Pinned" />}
            {b.format.toUpperCase()}
          </span>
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
  const { openNote, data, now } = useWorkspace()
  return (
    <button className="note-row" onClick={() => openNote(n.id)}>
      <FileText size={17} />
      <span className="grow truncate">
        {noteLabel(n, data.books)}
        {n.role && n.role !== 'main' && <small className="recent-kind">{roleNames[roleOf(n)]}</small>}
      </span>
      {n.tags[0] && <Tag name={n.tags[0]} />}
      <span className="note-ago">{relative(n.updated, now)}</span>
    </button>
  )
}

function FirstAction({
  icon: Icon,
  label,
  help,
  open,
}: {
  icon: typeof BookOpen
  label: string
  help: string
  open: () => void
}) {
  const id = useId()
  return (
    <div className="first-action">
      <Icon size={18} />
      <span>
        <button aria-describedby={id} onClick={open}>
          {label}
        </button>
        <small id={id}>{help}</small>
      </span>
      <ArrowRight size={16} />
    </div>
  )
}

function FirstSteps() {
  const { show, go, edit, card } = useWorkspace()
  return (
    <>
      <section className="hero first-reading">
        <div className="eyebrow row">
          <BookOpen size={17} /> Reading
        </div>
        <h2>Start with a passage</h2>
        <p>Every highlight goes into one reference note for the book.</p>
        <div className="desk-review-actions">
          <button className="btn primary" onClick={() => show({ kind: 'import' })}>
            <Upload size={16} />
            Import PDF or EPUB
          </button>
          <button className="btn desk-review-mine" onClick={() => show(jot())}>
            <PenLine size={15} />
            New fleeting note
          </button>
        </div>
      </section>
      <section className="reading first-actions">
        <div className="between section-title">
          <h2>From reading to recall</h2>
          <button className="inline-action" onClick={() => go('tour')}>
            View study guide <ArrowRight size={15} />
          </button>
        </div>
        <div className="panel">
          <FirstAction
            icon={BookOpen}
            label="View library"
            help="Flag a passage for your Inbox. Fleeting notes go there automatically."
            open={() => go('library')}
          />
          <FirstAction
            icon={FileText}
            label="New main note"
            help="Write one idea in your own words. Link it to an earlier idea or start a new train of thought."
            open={() => edit()}
          />
          <FirstAction
            icon={Layers}
            label="Create flashcard"
            help="Choose what you want to recall. Flashcards due for review will appear here."
            open={() => card()}
          />
        </div>
      </section>
    </>
  )
}
export default function Desk({ start }: { start: () => void }) {
  const {
    data,
    go,
    guidePractice,
    plan: { cards: due, reserve, reviews },
    review,
    show,
    edit,
    now,
  } = useWorkspace()
  const fresh =
    !guidePractice &&
    !data.books.length &&
    !data.notes.length &&
    !data.cards.length &&
    !data.boards?.length &&
    !data.flow
  const books = deskBooks(data.books)
  const allowed = useVisibility()
  const visible = useMemo(() => data.notes.filter(allowed.note), [data.notes, allowed])
  const notes = useMemo(() => latest(visible), [visible])
  const count = due.length
  const later = useMemo(() => (!count ? laterToday(data.cards, now) : null), [data.cards, count, now])
  const sample = !guidePractice && starterOnly(data)
  const examples = sample || guidePractice ? 0 : newExampleCount(due)
  const mine = count - examples
  const mineLabel = !reviews
    ? 'Review mine'
    : mine === reviews
      ? 'Review scheduled'
      : 'Review mine + scheduled'
  const decks = new Set(due.map((c) => c.deck)).size
  const date = new Date(now)
  return (
    <div className="page desk">
      <div className="between today-line">
        <div className="desk-heading row">
          <h1>Desk</h1>
          {sample && (
            <button
              className="example-guide"
              onClick={() => go('tour')}
              title="From reading to writing (G T)"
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
      <Reminder />
      {fresh ? (
        <FirstSteps />
      ) : (
        <>
          {guidePractice ? (
            <section className="hero">
              <div className="eyebrow row">
                <Layers size={17} />
                Guided practice
              </div>
              <h2>
                {guidePractice.count
                  ? guidePractice.count === 1
                    ? 'Practice one flashcard'
                    : 'Practice ' + guidePractice.count + ' flashcards'
                  : 'Ask a question'}
              </h2>
              <p>
                <span className="truncate" title={guidePractice.title}>
                  {guidePractice.title}
                </span>
              </p>
              <button className="btn primary" onClick={start}>
                {guidePractice.count ? 'Try practice' : 'Create flashcard'}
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
                  ? count + ' ' + (count === 1 ? 'flashcard' : 'flashcards') + ' to review'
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
                    {examples
                      ? examples + (examples === 1 ? ' new example' : ' new examples')
                      : decks + (sample ? ' example' : '') + (decks === 1 ? ' deck' : ' decks')}
                    <i /> About {minutes(count)}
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
                      {reserve.toLocaleString()} new {reserve === 1 ? 'flashcard' : 'flashcards'} in
                      reserve
                    </button>
                  ) : (
                    'No flashcards due right now.'
                  )
                ) : (
                  'Turn an idea into a question.'
                )}
              </p>
              <div className="desk-review-actions">
                <button className="btn primary" onClick={start}>
                  {count ? 'Start review' : 'Flashcards'} <ArrowRight size={17} />
                  {!!count && <kbd>Space</kbd>}
                </button>
                {sample && !trial && (
                  <button
                    className="btn desk-review-mine"
                    onClick={() => show({ kind: 'settings', section: 'examples' })}
                  >
                    Manage examples
                  </button>
                )}
                {!!examples && !!mine && (
                  <button
                    className="btn desk-review-mine"
                    onClick={() => review({ skipNewExamples: true })}
                    title="Keep all scheduled reviews and leave new examples for later"
                  >
                    {mineLabel}
                    <span>{mine.toLocaleString()}</span>
                    <span className="sr-only">{mine === 1 ? 'flashcard' : 'flashcards'}</span>
                  </button>
                )}
              </div>
            </section>
          )}
          {!guidePractice && <ContinueStudy />}
          <section className="reading">
            <div className="between section-title">
              <h2>{books.length ? 'Continue reading' : 'Start reading'}</h2>
              <div className="row reading-actions">
                {books.length === 3 && (
                  <button
                    className="inline-action"
                    aria-label="Import book"
                    title="Import PDF or EPUB"
                    onClick={() => show({ kind: 'import' })}
                  >
                    <Upload size={15} />
                    <span>Import book</span>
                  </button>
                )}
                <button className="inline-action" onClick={() => go('library')}>
                  View library <ArrowRight size={15} />
                </button>
              </div>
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
                      New main note
                    </button>
                  </div>
                )}
              </div>
            </section>
            <section className="desk-map">
              <div className="between section-title">
                <h2>Mind map</h2>
                <button className="inline-action" onClick={() => go('atlas')}>
                  Open Connections <ArrowRight size={15} />
                </button>
              </div>
              <div className="panel map-preview">
                <MiniMap notes={visible} />
                <button
                  style={{ position: 'absolute', inset: 0 }}
                  aria-label="Explore mind map"
                  onClick={() => go('atlas')}
                />
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
