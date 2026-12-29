import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import KeyGuide from './KeyGuide'
import { searchDescriptions } from '../descriptions'
import { chooseAppearance } from '../appearance'
import { drafts } from '../drafts'
import { modifierKey } from '../utils'
import { useBookSearch, type PassageHit } from '../bookSearch'
import { byDate, useWorkspace } from '../context'
import { rankedMatches } from '../search'
import {
  FlaskConical,
  PanelsTopLeft,
  CalendarDays,
  Compass,
  BookOpen,
  FileText,
  Layers,
  LibraryBig,
  HardDrive,
  Search,
  Upload,
  X,
  Waypoints,
  Moon,
  Timer,
  Sun,
  Keyboard,
  Lightbulb,
  Plus,
  Highlighter,
  History,
  NotebookPen,
} from 'lucide-react'
import '../dialogs.css'

// Search must accept text on the same key stroke that requests it. Keeping
// these controls in the initial bundle makes them independent of the slower
// editor, PDF parser, Markdown renderer and backup dialogs.
export default function Commands({ kind }: { kind: 'search' | 'create' | 'help' }) {
  const { show } = useWorkspace()
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const target = kind === 'create' ? '.palette-row' : 'input'
    dialog.querySelector<HTMLElement>(target)?.focus()
    return () => dialog.close()
  }, [kind])
  return (
    <dialog
      ref={ref}
      aria-label={kind}
      className={'modal modal-' + kind}
      onCancel={(e) => {
        e.preventDefault()
        show(null)
      }}
      onClick={(e) => {
        if (e.target === ref.current) show(null)
      }}
    >
      <div className="modal-inner">
        <button className="icon-btn dismiss" title="Close" aria-label="Close" onClick={() => show(null)}>
          <X size={19} />
        </button>
        {kind === 'help' ? <KeyGuide /> : <Palette create={kind === 'create'} />}
      </div>
    </dialog>
  )
}

type Action = {
  hit?: PassageHit
  label: string
  detail?: string
  icon: typeof BookOpen
  run: () => void
  key?: string
}
function Palette({ create = false }: { create?: boolean }) {
  const {
    go,
    data,
    show,
    edit,
    card,
    openNote,
    openSource,
    plan: { cards: due },
    review,
    store,
  } = useWorkspace()
  const [q, setQ] = useState('')
  const [index, setIndex] = useState(0)
  const term = q.toLowerCase().trim()
  const input = useRef<HTMLInputElement>(null)
  const { scan, start, stop, clear } = useBookSearch(data.books, store.getBlob)
  const canScan = !!(term && term.length <= 256 && data.books.length)
  function toggleScan() {
    setIndex(0)
    input.current?.focus()
    if (scan) clear()
    else if (canScan) start(q.trim())
  }
  const actions: Action[] = [
    { label: 'New note', detail: 'Capture an idea', icon: NotebookPen, run: () => edit(), key: 'N' },
    { label: 'Add card', detail: 'Make a flashcard', icon: Layers, run: () => card(), key: 'A' },
    {
      label: 'Import book',
      detail: 'PDF or EPUB',
      icon: Upload,
      run: () => show({ kind: 'import' }),
      key: 'I',
    },
    { label: 'New board', detail: 'Studio', icon: PanelsTopLeft, run: () => show({ kind: 'newBoard' }) },
  ]
  for (const item of drafts()) {
    const note = item.kind === 'note'
    const detail = note ? item.draft.title || item.draft.body : item.draft.front || item.draft.back
    actions.push({
      label: note ? 'Resume note' : 'Resume card',
      detail: detail || 'Untitled',
      icon: note ? NotebookPen : Layers,
      run: () => show({ ...item, resume: item.key }),
    })
  }
  const results = useMemo(() => {
    if (create || scan) return []
    const matches = rankedMatches<Action>(term, term ? 100 : 5)
    for (const n of data.notes.slice().sort(byDate)) {
      matches.add(
        n.title,
        () => [n.tags.join(' '), n.body, n.question, n.source?.quote, searchDescriptions(n)].join(' '),
        () => ({
          label: n.title,
          detail: n.tags.length ? 'Note · ' + n.tags.join(', ') : 'Note',
          icon: FileText,
          run: () => openNote(n.id),
        }),
      )
      if (matches.full()) return matches.results()
    }
    for (const b of data.boards ?? []) {
      matches.add(
        b.title,
        () => b.draft,
        () => ({
          label: b.title,
          detail: 'Studio board',
          icon: PanelsTopLeft,
          run: () => go('studio', b.id),
        }),
      )
      if (matches.full()) return matches.results()
    }
    const books = new Map(data.books.map((b) => [b.id, b]))
    for (const b of data.books) {
      matches.add(
        b.title,
        () => b.author + ' ' + b.format,
        () => ({
          label: b.title,
          detail: b.author + ' · ' + b.format.toUpperCase(),
          icon: BookOpen,
          run: () => go('reader', b.id),
        }),
      )
      if (matches.full()) return matches.results()
    }
    for (const c of data.cards) {
      matches.add(
        c.front,
        () => [c.deck, c.back, c.figure?.description].join(' '),
        () => ({ label: c.front, detail: 'Card · ' + c.deck, icon: Layers, run: () => card(c) }),
      )
      if (matches.full()) return matches.results()
    }
    for (const h of data.highlights) {
      const book = books.get(h.bookId)
      if (book)
        matches.add(
          h.quote,
          () => book.title,
          () => ({
            label: h.quote,
            detail: 'Highlight · ' + book.title,
            icon: Highlighter,
            run: () => openSource(h),
          }),
        )
      if (matches.full()) break
    }
    return matches.results()
  }, [data, term, create, !!scan])
  const commands: Action[] = [
    ...actions,
    {
      label: 'Personal comparison',
      detail: 'Compare four study routines',
      icon: FlaskConical,
      run: () => go('compare'),
    },
    { label: 'Study guide', detail: 'Try the four modes', icon: Compass, run: () => go('tour') },
    {
      label: 'Daily review plan',
      detail: 'Limit new cards',
      icon: CalendarDays,
      run: () => show({ kind: 'plan' }),
    },
    { label: 'Start review', icon: Layers, run: () => (due.length ? review() : go('cards')) },
    { label: 'Library', icon: LibraryBig, run: () => go('library') },
    { label: 'Studio', icon: PanelsTopLeft, detail: 'Boards & synthesis', run: () => go('studio') },
    {
      label: 'Discover connections',
      icon: Lightbulb,
      detail: 'Atlas · Find unlinked mentions',
      run: () => go('discover'),
    },
    { label: 'Mind map', icon: Waypoints, detail: 'Atlas', run: () => go('atlas') },
    { label: 'Study session', icon: Moon, detail: 'Flow', run: () => go('flow') },
    { label: 'Focus timer', detail: 'G B', icon: Timer, run: () => show({ kind: 'timer' }) },
    { label: 'Keyboard shortcuts', icon: Keyboard, run: () => show({ kind: 'help' }) },
    ...(data.notes.length > 1
      ? [
          {
            label: 'Explain a connection',
            icon: Waypoints,
            detail: 'Atlas',
            run: () => show({ kind: 'connection', left: data.notes[0].id }),
          },
        ]
      : []),
    {
      label: 'Ten-minute guide',
      detail: 'Try all four workspaces',
      icon: BookOpen,
      run: () => show({ kind: 'guide' }),
    },
    {
      label:
        document.documentElement.dataset.appearance === 'night'
          ? 'Switch to day mode'
          : 'Switch to night mode',
      icon: document.documentElement.dataset.appearance === 'night' ? Sun : Moon,
      detail: 'Appearance',
      run: () => {
        chooseAppearance(document.documentElement.dataset.appearance === 'night' ? 'day' : 'night')
        show(null)
      },
    },
    { label: 'Learning science', icon: Lightbulb, run: () => show({ kind: 'science' }) },
    { label: 'Markdown import and export', icon: FileText, run: () => show({ kind: 'markdown' }) },
    {
      label: 'Note history',
      icon: History,
      detail: 'Edits and deleted notes',
      run: () => show({ kind: 'history' }),
    },
    { label: 'Settings and backup', icon: HardDrive, run: () => show({ kind: 'settings' }) },
  ]
  const list: Action[] = scan
    ? scan.hits.map((hit) => ({
        hit,
        label: hit.title,
        icon: BookOpen,
        run: () => openSource(hit.source),
      }))
    : create
      ? actions
      : term
        ? [
            ...commands.filter((c) => c.label.toLowerCase() === term),
            ...results,
            ...commands.filter(
              (c) =>
                c.label.toLowerCase() !== term &&
                (c.label + ' ' + (c.detail ?? '')).toLowerCase().includes(term),
            ),
          ].slice(0, 100)
        : [...commands, ...results.slice(0, 5)]
  useEffect(() => {
    document.querySelector('.palette-row.selected')?.scrollIntoView({ block: 'nearest' })
  }, [index, term, !!scan])
  function keys(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return
    if (!create && canScan && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      toggleScan()
      return
    }
    if (create) {
      const action = actions.find((a) => a.key === e.key.toUpperCase())
      if (action) {
        e.preventDefault()
        action.run()
        return
      }
    }
    if (!list.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length
      setIndex(next)
      if (e.target instanceof HTMLButtonElement)
        e.currentTarget.querySelectorAll<HTMLButtonElement>('.palette-row')[next]?.focus()
    } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      list[index]?.run()
    }
  }
  return (
    <div className="palette" onKeyDown={keys} tabIndex={-1}>
      {create ? (
        <h2>Create</h2>
      ) : (
        <label className="row">
          <Search size={20} />
          <input
            autoFocus
            ref={input}
            placeholder="Search notes, books, cards and actions…"
            aria-label="Search workspace"
            value={q}
            onChange={(e) => {
              if (scan) clear()
              setQ(e.target.value)
              setIndex(0)
            }}
          />
        </label>
      )}
      {!create && canScan && (
        <div className="search-books">
          <button className="inline-action" onClick={toggleScan}>
            <BookOpen size={16} />
            {scan ? 'Back to workspace' : 'Search inside books'}
            <kbd aria-hidden="true">{modifierKey} ↵</kbd>
          </button>
          {scan ? (
            <>
              <small role="status">{scan.progress}</small>
              {scan.state === 'searching' && (
                <button
                  className="btn small-btn"
                  onClick={() => {
                    stop()
                    input.current?.focus()
                  }}
                >
                  Stop
                </button>
              )}
            </>
          ) : (
            <small>PDF & EPUB</small>
          )}
        </div>
      )}
      {scan && scan.failed > 0 && (
        <p className="scan-warning">
          {scan.failed} {scan.failed === 1 ? 'book' : 'books'} could not be fully read.
        </p>
      )}
      <div className="palette-list">
        {list.map(({ label, detail, icon: Icon, run, key, hit }, i) => (
          <button
            key={i}
            className={'palette-row ' + (index === i ? 'selected' : '')}
            onClick={run}
            onFocus={() => setIndex(i)}
          >
            <Icon size={19} />
            {hit ? (
              <span className="book-excerpt">
                <span>
                  <strong>{label}</strong> · {hit.location}
                </span>
                <span>
                  {hit.before}
                  <mark>{hit.source.quote}</mark>
                  {hit.after}
                </span>
              </span>
            ) : (
              <span className="truncate">{label}</span>
            )}
            {detail && <small className="truncate">{detail}</small>}
            {key && <kbd>{key}</kbd>}
          </button>
        ))}
        {!list.length && scan && (
          <div className="empty-state">
            {scan.state === 'searching'
              ? 'Looking through your books…'
              : scan.state === 'stopped'
                ? 'Search stopped.'
                : 'No matching passages. Try a shorter phrase. Scans without a text layer aren’t searchable.'}
          </div>
        )}
        {!list.length && !scan && (
          <div className="empty-state">
            <p>No matches found.</p>
            <button className="btn" onClick={() => edit({ title: q })}>
              <Plus size={16} />
              Create a note
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
