import { TimerPanel } from './FocusClock'
import { ReviewPlan, PlanSetting } from './ReviewPlan'
import MapCard from './mapStudy/MapCard'
import EditGuard from './EditGuard'
import { DescribeLink } from './DescribeLink'
import { searchDescriptions } from './descriptions'
import BookNotebook from './reader/BookNotebook'
import BoardDialogs from './studio/BoardDialogs'
import lakeUrl from '../output/pdf/lake-feedback.pdf?url'
import MapRecall from './MapRecall'
import NoteHistory from './NoteHistory'
import { chooseAppearance, getAppearance, watchAppearance } from './appearance'
import { Connection } from './Connection'
import { drafts, hold, discard, isDraftHeld, transientOnly, reopenDraft, finishDraft } from './drafts'
import { uid, modifierKey } from './utils'
import { useBookSearch, type PassageHit } from './bookSearch'
import { Offline } from './Offline'
import {
  useMemo,
  useSyncExternalStore,
  useCallback,
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
  type ReactNode,
} from 'react'
import {
  ArrowRight,
  FlaskConical,
  PanelsTopLeft,
  CalendarDays,
  Compass,
  BookOpen,
  Download,
  FileText,
  Layers,
  LibraryBig,
  HardDrive,
  Search,
  Upload,
  X,
  RotateCcw,
  Waypoints,
  Moon,
  Timer,
  Sun,
  Monitor,
  Keyboard,
  Lightbulb,
  Plus,
  Highlighter,
  History,
  NotebookPen,
  Trash2,
} from 'lucide-react'
import { useWorkspace, replace, byDate, type Overlay } from './context'
import { MarkdownTransfer } from './MarkdownTransfer'
import { rankedMatches } from './search'
import { decodeFigure } from './figures'
import CardForm from './recall/CardForm'
import { NoteForm, Body } from './Notes'
import { inspectBook } from './reader/import'
import { download } from './utils'
import { seed } from './seed'
import science from '../docs/science.md?raw'
import guide from '../docs/try-lumen.md?raw'
import './dialogs.css'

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
        () => [n.tags.join(' '), n.body, n.source?.quote, searchDescriptions(n)].join(' '),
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

function ImportBook() {
  const { write, go, toast } = useWorkspace()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
    },
    [],
  )
  async function load(inputFile?: File | 'sample') {
    if (busy || !inputFile) return
    setBusy(true)
    setStatus('Opening ' + (inputFile === 'sample' ? 'the field guide' : inputFile.name) + '…')
    try {
      let file: File
      if (inputFile === 'sample') {
        const response = await fetch(lakeUrl)
        if (!response.ok) throw Error('The field guide is unavailable. Connect and try again.')
        file = new File([await response.blob()], 'lake-feedback.pdf', { type: 'application/pdf' })
      } else file = inputFile
      if (!live.current) return
      const b = await inspectBook(file)
      if (!live.current) return
      write((d) => ({ ...d, books: [b, ...d.books] }), { [b.id]: file })
      go('reader', b.id)
      toast('Added to library')
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to read this file.')
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="stack">
      <h2>Import book</h2>
      <p className="muted">Read a local PDF or DRM-free EPUB. Your files stay in this browser.</p>
      <input
        type="file"
        ref={input}
        hidden
        aria-label="Import book file"
        accept=".pdf,.epub"
        onChange={(e) => load(e.target.files?.[0])}
      />
      <button
        className={'drop-target ' + (drag ? 'over' : '')}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          load(e.dataTransfer.files[0])
        }}
      >
        <Upload size={29} />
        <strong>Choose a file or drop it here</strong>
        <span>PDF or EPUB · up to 256 MB</span>
      </button>
      <div className="row guide-import">
        <BookOpen size={21} />
        <span className="grow">
          Why ice changes a lake<small>6-page PDF · Diagram & practice quiz</small>
        </span>
        <button type="button" className="btn" disabled={busy} onClick={() => load('sample')}>
          Try the field guide
        </button>
      </div>
      {status && (
        <p role="status" className={busy ? 'muted' : 'danger-text'}>
          {status}
        </p>
      )}
    </div>
  )
}

function AppearanceSetting() {
  const current = useSyncExternalStore(watchAppearance, getAppearance)
  return (
    <section className="stack">
      <h3>Appearance</h3>
      <div className="appearance-control" role="group" aria-label="Appearance">
        {(
          [
            ['day', 'Day', Sun],
            ['night', 'Night', Moon],
            ['system', 'System', Monitor],
          ] as const
        ).map(([value, name, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => chooseAppearance(value)}
            aria-pressed={value === current}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <small className="muted">Change the page color separately in the reader’s display settings.</small>
    </section>
  )
}

function Settings() {
  const { data, go, show, write, store, restoreBackup } = useWorkspace()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
    },
    [],
  )
  const [recover, setRecover] = useState(false)
  const saveState = store.snapshot().status
  const unsaved = saveState === 'conflict' || saveState === 'failed'
  async function backup(recovery = false) {
    setBusy(true)
    setStatus('Gathering your books…')
    setRecover(false)
    try {
      const { exportBackup, recoveryBackup } = await import('./backup')
      let memoryOnly = false
      const file = await store.prepareBackup(
        data,
        () => {
          if (recovery) return recoveryBackup(data, store.getBlob)
          return exportBackup(data, store.getBlob, (fraction) =>
            setStatus('Preparing backup · ' + Math.floor(100 * fraction) + '%'),
          )
        },
        recovery
          ? (read) => {
              memoryOnly = true
              return recoveryBackup(data, read)
            }
          : undefined,
      )
      if (!file) {
        setStatus(
          store.snapshot().status === 'saved'
            ? 'The library changed. Reload this tab, then export again.'
            : 'The library changed. Keep this tab open and try exporting again.',
        )
        return
      }
      if (memoryOnly) {
        download(file, 'Lumen-tab-recovery.lumen')
        setStatus('Recovered this tab’s work. Books and diagrams stored only on disk were left out.')
        return
      }
      const name = recovery ? 'recovery' : new Date().toISOString().slice(0, 10)
      download(file, 'Lumen-' + name + '.lumen')
      setStatus(
        recovery
          ? 'Recovery copy prepared. Unavailable files were left out.'
          : 'Backup prepared. Keep the downloaded file somewhere safe.',
      )
    } catch (e) {
      if (recovery) {
        download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'Lumen-raw-data.json')
        setStatus('Downloaded raw JSON for manual recovery. This is not a restorable backup.')
        return
      }
      setRecover(true)
      setStatus(e instanceof Error ? e.message : 'Backup failed.')
    } finally {
      setBusy(false)
    }
  }
  async function restore(file?: File) {
    if (!file) return
    setBusy(true)
    setStatus('')
    try {
      const { parseBackup } = await import('./backup')
      const next = await parseBackup(file, (fraction) =>
        setStatus('Checking backup · ' + Math.floor(100 * fraction) + '%'),
      )
      if (!live.current) return
      show({
        kind: 'confirm',
        title: 'Restore backup?',
        description:
          'Replace the library in this browser with ' +
          next.data.books.length +
          ' books, ' +
          next.data.notes.length +
          ' notes and ' +
          next.data.cards.length +
          ' cards from this backup?' +
          (next.data.comparison
            ? ' This also restores the saved study comparison.'
            : data.comparison
              ? ' This backup has no study comparison, so your current comparison will be removed.'
              : '') +
          ' Export your current library first if you want to keep it. Unfinished note and card edits will remain as separate drafts in this tab.' +
          (!store.nativeBookFiles && file.size > 128 * 1024 ** 2
            ? ' This browser needs extra memory to restore a large collection. For best results, use a regular browser window with enough free storage.'
            : ''),
        label: 'Restore backup',
        action: () => restoreBackup(next),
      })
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Restore failed.')
    } finally {
      if (input.current) input.current.value = ''
      setBusy(false)
    }
  }
  const samples =
    data.books.some((b) => b.id.startsWith('guide-')) ||
    data.notes.some((n) => n.id.startsWith('idea-')) ||
    data.cards.some((c) => c.id.startsWith('sample-'))
  function sampleChange() {
    show({
      kind: 'confirm',
      title: samples ? 'Remove example library?' : 'Add example library?',
      description: samples
        ? 'This removes the starter books, highlights inside them, starter notes, the sample board, cards and their history, including your edits to those examples. Your own notes, books and cards stay.' +
          (data.flow?.noteId?.startsWith('idea-') && data.flow.step < 4
            ? ' This also ends the open Flow session and removes its response.'
            : '')
        : 'Add three illustrated guides, 15 notes, 12 cards and a Studio board to your library.',
      label: samples ? 'Remove examples' : 'Add examples',
      action: () => {
        if (samples)
          write((d) => {
            const remove = (id: string) => id.startsWith('idea-')
            return {
              ...d,
              books: d.books.filter((b) => !b.id.startsWith('guide-')),
              highlights: d.highlights.filter((h) => !h.bookId.startsWith('guide-')),
              notes: d.notes
                .filter((n) => !remove(n.id))
                .map((n) => ({
                  ...n,
                  links: n.links.filter((k) => !remove(k)),
                  descriptions: n.descriptions?.filter((d) => !remove(d.to)),
                })),
              cards: d.cards
                .filter((c) => !c.id.startsWith('sample-'))
                .map((c) => ({ ...c, noteId: c.noteId && remove(c.noteId) ? undefined : c.noteId })),
              logs: d.logs.filter((l) => !l.cardId.startsWith('sample-')),
              noteHistory: d.noteHistory?.filter((entry) => !remove(entry.note.id)),
              boards: d.boards?.filter((b) => b.id !== 'sample-board'),
              positions: Object.fromEntries(Object.entries(d.positions).filter(([id]) => !remove(id))),
              flow: d.flow?.noteId && remove(d.flow.noteId) ? undefined : d.flow,
            }
          })
        else {
          const { data: x, files } = seed()
          const names = new Set(data.notes.map((n) => n.title.toLowerCase()))
          for (const n of x.notes) while (names.has(n.title.toLowerCase())) n.title += ' (example)'
          write(
            (d) => ({
              ...d,
              boards: [...(d.boards ?? []).filter((b) => b.id !== 'sample-board'), ...x.boards!],
              books: [...d.books, ...x.books],
              notes: [...d.notes, ...x.notes],
              cards: [...d.cards, ...x.cards],
            }),
            files,
          )
        }
        go('desk')
      },
    })
  }
  return (
    <div className="settings stack">
      <h2>Settings</h2>
      <AppearanceSetting />
      <PlanSetting />
      <div className="stack">
        <h3 className="row">
          <HardDrive size={18} />
          Local library
        </h3>
        <p>
          {data.books.length} books · {data.notes.length} notes · {data.cards.length} cards ·{' '}
          {data.logs.length} reviews
        </p>
        {unsaved ? (
          <p className="danger-text">
            This copy includes unsaved work from this tab. Another tab may have replaced books or
            diagrams. Check the files before relying on this copy and back up the saved library too.
          </p>
        ) : (
          <p className="muted">
            Saved in this browser on this site. Clearing site data or changing devices can leave your
            library behind. Export regularly to keep a copy of your books and study history.
          </p>
        )}
        <div className="row wrap">
          <button
            disabled={busy || saveState === 'saving'}
            className="btn primary"
            onClick={() => backup()}
          >
            <Download size={16} />
            Export backup
          </button>
          <button
            className="btn"
            disabled={busy || saveState !== 'saved'}
            onClick={() => input.current?.click()}
          >
            <RotateCcw size={16} />
            Restore backup
          </button>
          <input
            type="file"
            hidden
            ref={input}
            aria-label="Backup file"
            accept=".lumen"
            onChange={(e) => restore(e.target.files?.[0])}
          />
        </div>
        {status && <p role="status">{status}</p>}
        {recover && (
          <div className="stack">
            <p>
              Recover notes, highlights, cards, schedules and any readable files. Missing books and
              diagrams will be left out.
            </p>
            <button className="btn" onClick={() => backup(true)}>
              Download recovery copy
            </button>
          </div>
        )}
        <button className="inline-action" onClick={() => show({ kind: 'markdown' })}>
          <FileText size={16} />
          Import or export Markdown <ArrowRight size={14} />
        </button>
        <button className="inline-action" onClick={() => show({ kind: 'history' })}>
          <History size={16} /> Note history <ArrowRight size={14} />
        </button>
      </div>
      <Offline />
      <div className="stack">
        <h3>Example library</h3>
        <p className="muted">
          The three short Lumen Editions field guides include linked notes and starter flashcards to test
          the workspaces.
        </p>
        <button className="btn" onClick={sampleChange}>
          {samples ? <Trash2 size={16} /> : <Plus size={16} />}
          {samples ? 'Remove examples' : 'Add examples'}
        </button>
      </div>
      <button className="inline-action" onClick={() => show({ kind: 'guide' })}>
        <BookOpen size={17} />
        Ten-minute guide <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'science' })}>
        <Lightbulb size={17} />
        Learning science and references <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'help' })}>
        <Keyboard size={17} />
        Keyboard shortcuts <ArrowRight size={15} />
      </button>
    </div>
  )
}

function Help() {
  const groups = [
    [
      'Workspace',
      ['Search everything', '⌘ / Ctrl + K'],
      ['Search inside books from search', '⌘ / Ctrl + Enter'],
      ['Desk, Atlas, Flow or Studio', 'G D', 'G M', 'G F', 'G S'],
      ['Study guide', 'G T'],
      ['Personal comparison', 'G P'],
      ['Discover connections', 'G U'],
      ['Open library, notes or cards', 'G L', 'G N', 'G C'],
      ['New note or card', 'N', 'A'],
      ['Repeat the last Open note or Practice confirmation', 'G O'],
      ['Start review on Desk', 'Space'],
      ['Set the daily plan on Desk', 'D'],
      ['Open focus timer', 'G B'],
      ['Review current cards', 'R'],
      ['Keep note or card draft in this tab', 'Esc'],
      ['Shortcuts', '?'],
    ],
    [
      'Reading',
      ['Scroll or turn', 'J / K', 'Space'],
      ['Change page', '← / →'],
      ['Find text', 'F'],
      ['Display settings', 'A'],
      ['Jump to bookmark', '1–9'],
      ['Toggle focus mode', 'Z'],
      ['Bookmark or show bookmarks', 'B', 'Shift + B'],
      ['Hide highlights for recall', 'R'],
      ['Read from a citation', 'Shift + R'],
      ['Select a passage and move', 'S', '↑ / ↓'],
      ['Write in the margin', 'M'],
      ['Capture a diagram', 'I'],
      ['Read PDF text in the crop', 'I then T'],
      ['Study selection in Flow', 'Shift + F'],
      ['Extend the selection', 'Shift + ↑ / ↓'],
      ['Highlight, note or card from selection', 'H', 'N', 'C'],
      ['Return', 'Esc'],
    ],
    [
      'Notes & library',
      ['Move selection', 'J / K'],
      ['Search here', '/'],
      ['Edit note or make card', 'E', 'C'],
      ['Link notes', '[['],
      ['Save note', '⌘ / Ctrl + Enter'],
      ['Import in library', 'I'],
      ['Open book notebook in library', 'B'],
      ['Short review in Flashcards', 'S'],
    ],
    [
      'Discover',
      ['Compare previous or next', 'K / J'],
      ['Search current list', '/'],
      ['Reverse link direction', 'D'],
      ['Link notes or undo', 'L', 'Z'],
      ['Describe new link', 'Y'],
      ['Explain in a note', 'X'],
    ],
    [
      'Atlas & Flow',
      ['Find a note in Atlas', '/'],
      ['Discover from Atlas or Notes', 'U'],
      ['Move between ideas', 'J / K', 'Arrows'],
      ['Follow connected ideas', 'Shift + Arrows'],
      ['Zoom or fit map', '+ / −', '0'],
      ['Connect selected note', 'L'],
      ['Describe a link in Atlas', 'Y'],
      ['Create a linked branch in Atlas', 'B'],
      ['Explain a connection', 'X'],
      ['Recall the map', 'Q'],
      ['Make a map card', 'I'],
      ['Advance Flow', 'Space', 'Ctrl / ⌘ + Enter'],
    ],
    [
      'Studio',
      ['Send selected text or note to Studio', 'P'],
      ['Collect material', '/'],
      ['Move between items', 'J / K'],
      ['Change column or order', 'Shift + ← / →', 'Shift + ↑ / ↓'],
      ['Hide or reveal sources', 'Space'],
      ['Write your synthesis', 'W'],
      ['Reveal or save from the editor', '⌘ / Ctrl + Enter'],
    ],
    [
      'Review',
      ['Reveal or rate Good', 'Space'],
      ['Again, Hard, Good, Easy', '1', '2', '3', '4'],
      ['Type answer or edit card', 'T', 'E'],
      ['Enlarge or fit a card image', 'I'],
      ['Bury or flag', 'B', 'F'],
      ['Undo', 'Z'],
      ['End session', 'Esc'],
    ],
  ] as [string, ...string[][]][]
  const { show } = useWorkspace()
  return (
    <div className="stack">
      <h2>Keyboard shortcuts</h2>
      <p className="muted">
        Press G followed by a destination key. Letter shortcuts pause while you type.
      </p>
      {groups.map(([name, ...items]) => (
        <section key={name} className="key-help">
          <h3>{name}</h3>
          {items.map(([desc, ...keys]) => (
            <div key={desc} className="between">
              <span>{desc}</span>
              <span className="row">
                {keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </span>
            </div>
          ))}
        </section>
      ))}
      <button className="inline-action" onClick={() => show({ kind: 'guide' })}>
        <BookOpen size={17} />
        Ten-minute guide <ArrowRight size={15} />
      </button>
      <button className="inline-action" onClick={() => show({ kind: 'science' })}>
        How Lumen supports learning <ArrowRight size={14} />
      </button>
    </div>
  )
}

export default function Dialogs({ overlay }: { overlay: Overlay }) {
  const { data, show, write, toast, store, page } = useWorkspace()
  const [o] = useState(() => reopenDraft(overlay, data))
  const close = () => show(null)
  const ref = useRef<HTMLDialogElement>(null)
  const [key] = useState(
    () => ('resume' in o && o.resume) || ('draft' in o ? o.kind + '-' + (o.draft.id ?? uid()) : ''),
  )
  const finish = (savedId?: string) => {
    if (savedId && (o.kind === 'note' || o.kind === 'card')) {
      const kind = o.kind
      const offer = !o.draft.id && page !== 'review'
      finishDraft(store, key, () =>
        toast(kind === 'note' ? 'Note saved' : 'Card saved', offer ? { kind, id: savedId } : undefined),
      )
    } else discard(key)
    close()
  }
  const editGuard = useRef<{ cancel: () => void }>(null)
  const dismiss = () => {
    if (editGuard.current) return editGuard.current.cancel()
    if (key && isDraftHeld(key))
      toast(
        transientOnly()
          ? 'Draft kept until reload. Reopen from New.'
          : 'Draft kept in this tab. Reopen from New.',
      )
    close()
  }
  const holdNote = useCallback(
    (draft: Partial<import('./types').Note>) => {
      const original = draft.id ? data.notes.find((n) => n.id === draft.id) : undefined
      hold({ key, kind: 'note', draft, baseLinks: original?.links }, original)
    },
    [key],
  )
  const holdCard = useCallback(
    (draft: import('./recall/types').CardDraft) =>
      hold(
        { key, kind: 'card', draft },
        draft.id ? data.cards.find((c) => c.id === draft.id) : undefined,
      ),
    [key],
  )
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    const target =
      el.querySelector<HTMLInputElement>('[data-initial-focus]') ??
      el.querySelector<HTMLInputElement>('input:not([type=file]),textarea')
    if (o.kind === 'create') el.querySelector<HTMLButtonElement>('.palette-row')?.focus()
    else if (target) target.focus()
    return () => el.close()
  }, [])
  function body(): ReactNode {
    switch (o.kind) {
      case 'boards':
      case 'newBoard':
      case 'renameBoard':
      case 'collect':
      case 'evidence':
      case 'publish':
      case 'pin':
        return (
          <EditGuard ref={editGuard}>
            <BoardDialogs action={o} />
          </EditGuard>
        )
      case 'plan':
        return (
          <EditGuard ref={editGuard}>
            <ReviewPlan />
          </EditGuard>
        )
      case 'mapCard':
        return <MapCard id={o.id} hide={o.hide} />
      case 'describe':
        return (
          <EditGuard ref={editGuard}>
            <DescribeLink from={o.from} to={o.to} directed={o.directed} />
          </EditGuard>
        )
      case 'note':
        return <NoteForm draft={o.draft} onDraft={holdNote} onFinish={finish} />
      case 'bookNotebook':
        return <BookNotebook id={o.id} />
      case 'history':
        return <NoteHistory id={o.id} />
      case 'recallMap':
        return <MapRecall id={o.id} />
      case 'connection':
        return <Connection left={o.left} right={o.right} />
      case 'card':
        return (
          <CardForm
            draft={o.draft}
            {...data}
            onDraft={holdCard}
            getBlob={store.getBlob}
            onSave={(c, imageData) => {
              const files =
                c.figure && imageData ? { [c.figure.id]: decodeFigure(imageData) } : undefined
              write((d) => ({ ...d, cards: replace(d.cards, c) }), files)
              finish(c.id)
            }}
            onClose={() => finish()}
          />
        )
      case 'search':
        return <Palette />
      case 'create':
        return <Palette create />
      case 'markdown':
        return <MarkdownTransfer />
      case 'restoreFailure':
        return (
          <div className="stack">
            <h2>Backup was not restored</h2>
            <p role="alert">
              {o.changed
                ? 'The library changed while this backup was open. Check the latest changes before restoring again.'
                : 'The browser could not save the replacement. Your previous library and drafts are unchanged. Check available storage and try again.'}
            </p>
            <div className="modal-actions">
              <button
                data-initial-focus
                className="btn primary"
                onClick={() => show({ kind: 'settings' })}
              >
                Back to settings
              </button>
            </div>
          </div>
        )
      case 'timer':
        return <TimerPanel />
      case 'settings':
        return <Settings />
      case 'help':
        return <Help />
      case 'guide':
        return (
          <div className="stack">
            <Body preview text={guide} />
            <button className="inline-action" onClick={() => show({ kind: 'science' })}>
              Learning science and references <ArrowRight size={16} />
            </button>
          </div>
        )
      case 'science':
        return <Body text={science} />
      case 'import':
        return <ImportBook />
      case 'confirm':
        return (
          <div className="stack">
            <h2>{o.title}</h2>
            <p>{o.description}</p>
            <div className="modal-actions">
              <button className="btn" onClick={close}>
                Cancel
              </button>
              <button
                className={'btn ' + (o.tone ?? 'danger')}
                onClick={() => {
                  close()
                  o.action()
                }}
              >
                {o.label}
              </button>
            </div>
          </div>
        )
    }
  }
  return (
    <dialog
      ref={ref}
      aria-label={o.kind === 'timer' ? 'Focus timer' : o.kind}
      className={'modal modal-' + o.kind}
      onKeyDown={(e) => {
        // A repeated native cancel can become noncancelable while a
        // nested confirmation keeps the board editor open.
        if (!editGuard.current || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing)
          return
        e.preventDefault()
        if (!e.repeat) dismiss()
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !['note', 'card'].includes(o.kind)) dismiss()
      }}
    >
      <div className="modal-inner">
        <button className="icon-btn dismiss" title="Close" aria-label="Close" onClick={dismiss}>
          <X size={19} />
        </button>
        {'resume' in o && o.resume && o.draft.id && (
          <p className="resume-message">Resumed your unfinished edit. Cancel discards it.</p>
        )}
        {body()}
      </div>
    </dialog>
  )
}
