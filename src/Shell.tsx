import { pendingChecks } from './lab/records'
import { TourRibbon } from './tour/run'
import { modifierKey } from './utils'
import { useMemo, useEffect, useState, type ReactNode } from 'react'
import {
  Home,
  Compass,
  PanelLeft,
  Plus,
  Settings2,
  Keyboard,
  Search,
  Layers,
  Waypoints,
  PanelsTopLeft,
  LibraryBig,
  NotebookPen,
  LayoutDashboard,
  Moon,
  Menu,
  X,
  Timer,
  Pause,
  Play,
  RotateCcw,
  TriangleAlert,
  ChevronDown,
} from 'lucide-react'
import { color, tagsOf, useWorkspace } from './context'
import './shell.css'

const nav = [
  ['desk', 'Home', Home],
  ['library', 'Library', LibraryBig],
  ['notes', 'Notes', NotebookPen],
  ['atlas', 'Mind map', Waypoints],
  ['cards', 'Flashcards', Layers],
] as const
const modes = [
  ['desk', 'Desk', LayoutDashboard],
  ['atlas', 'Atlas', Waypoints],
  ['flow', 'Flow', Moon],
  ['studio', 'Studio', PanelsTopLeft],
] as const

function TimerButton() {
  const [seconds, setSeconds] = useState(25 * 60)
  const [end, setEnd] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const { toast } = useWorkspace()
  useEffect(() => {
    if (!end) return
    const tick = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setSeconds(left)
      if (left === 0) {
        setEnd(null)
        toast('Focus session complete. Time for a break.')
      }
    }, 500)
    return () => clearInterval(tick)
  }, [end])
  useEffect(() => {
    if (!open) return
    const click = (e: Event) => {
      if (!(e.target as HTMLElement).closest('.focus-clock')) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', click)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', click)
      window.removeEventListener('keydown', escape, true)
    }
  }, [open])
  const display =
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  return (
    <div className="focus-clock">
      <button
        className={'clock-button ' + (end ? 'running' : '')}
        aria-label="Focus timer"
        aria-expanded={open}
        title="Focus timer"
        onClick={() => setOpen(!open)}
      >
        <Timer size={19} />
        {end || seconds % 60 !== 0 ? display : null}
      </button>
      {open && (
        <div className="panel clock-panel stack">
          <div className="between">
            <strong>Focus timer</strong>
            <button className="icon-btn" aria-label="Close timer" onClick={() => setOpen(false)}>
              <X size={16} />
            </button>
          </div>
          <div className="timer-readout">{display}</div>
          <div className="row">
            {[5, 15, 25, 50].map((m) => (
              <button
                className="btn small-btn"
                key={m}
                onClick={() => {
                  setEnd(null)
                  setSeconds(m * 60)
                }}
              >
                {m}m
              </button>
            ))}
          </div>
          <div className="row">
            <button
              disabled={!seconds}
              className="btn primary grow"
              onClick={() => setEnd(end ? null : Date.now() + seconds * 1000)}
            >
              {end ? <Pause size={16} /> : <Play size={16} />}
              {end ? 'Pause' : 'Start'}
            </button>
            <button
              className="btn"
              aria-label="Reset timer"
              onClick={() => {
                setEnd(null)
                setSeconds(1500)
              }}
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Shell({ children }: { children: ReactNode }) {
  const {
    go,
    page,
    id,
    data,
    plan: { cards: due },
    show,
    store,
    active,
  } = useWorkspace()
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [expand, setExpand] = useState(false)
  const pending = pendingChecks(data.comparison, Date.now())
  const variant =
    page === 'tour' || page === 'compare'
      ? undefined
      : page === 'discover'
        ? 'atlas'
        : page === 'atlas' || page === 'flow' || page === 'studio'
          ? page
          : 'desk'
  const status = store.snapshot().status
  const chosen =
    page === 'discover' ? 'atlas' : page === 'reader' ? 'library' : page === 'review' ? 'cards' : page
  const tags = useMemo(() => tagsOf(data.notes), [data.notes])
  useEffect(() => {
    setMobile(false)
    document.querySelector('main')?.scrollTo(0, 0)
  }, [page, id])
  useEffect(() => {
    if (!mobile) return
    const media = matchMedia('(max-width:900px)')
    const change = () => {
      if (!media.matches) setMobile(false)
    }
    media.addEventListener('change', change)
    document.querySelector<HTMLButtonElement>('.rail .search-launch')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobile(false)
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.show-rail')?.focus())
      }
      if (e.key !== 'Tab') e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      media.removeEventListener('change', change)
    }
  }, [mobile])
  const toggle = () =>
    window.matchMedia('(max-width: 900px)').matches ? setMobile((m) => !m) : setCollapsed((c) => !c)
  const modal = (kind: 'settings' | 'search' | 'help' | 'create') => {
    setMobile(false)
    show({ kind })
  }
  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (mobile ? ' nav-open' : '')}>
      {mobile && (
        <button
          aria-label="Close navigation"
          className="mobile-scrim"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className="rail" aria-label="Sidebar">
        <div className="brand-row between">
          <button onClick={() => go('desk')}>
            <img src="/sun.svg" width={33} height={33} alt="" />
            Lumen
          </button>
          <button
            className="icon-btn"
            onClick={toggle}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeft size={18} />
          </button>
        </div>
        <button className="search-launch" onClick={() => modal('search')}>
          <Search size={17} />
          Search<kbd aria-hidden="true">{modifierKey} K</kbd>
        </button>
        <nav aria-label="Workspace" className="rail-nav">
          {nav.map(([p, label, Icon]) => (
            <button
              onClick={() => {
                go(p)
                setMobile(false)
              }}
              key={p}
              aria-current={
                chosen === p && !(p === 'notes' && id.startsWith('tag:')) ? 'page' : undefined
              }
            >
              <Icon size={19} />
              {label}
              {p === 'cards' && due.length > 0 && <span className="due-pill">{due.length}</span>}
            </button>
          ))}
        </nav>
        <div className="rail-topics">
          <div className="between">
            <h2 className="eyebrow">Topics</h2>
            <button
              className="icon-btn"
              title="Add a note with a topic"
              aria-label="Add note with topic"
              onClick={() => {
                setMobile(false)
                show({ kind: 'note', draft: { tags: [''] } })
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          {tags.length === 0 && <p className="muted">Tag a note to group it here.</p>}
          {tags.slice(0, expand ? undefined : 7).map(([tag, count]) => (
            <button
              key={tag}
              aria-current={id === 'tag:' + tag ? 'page' : undefined}
              onClick={() => {
                go('notes', 'tag:' + tag)
                setMobile(false)
              }}
            >
              <i className="dot" style={{ background: color(tag) }} />
              <span className="truncate">{tag}</span>
              <span>{count}</span>
            </button>
          ))}
          {tags.length > 7 && (
            <button onClick={() => setExpand(!expand)}>
              <ChevronDown size={15} />
              {expand ? 'Fewer topics' : 'All topics'}
            </button>
          )}
        </div>
        <div className="rail-foot rail-nav">
          <button
            onClick={() => {
              setMobile(false)
              go('tour')
            }}
            aria-current={page === 'tour' || page === 'compare' ? 'page' : undefined}
            title="Study guide (G T)"
          >
            <Compass size={18} /> Study guide
            {pending > 0 && (
              <span className="due-pill" title="Comparison checks available">
                {pending}
              </span>
            )}
          </button>
          <button onClick={() => modal('help')}>
            <Keyboard size={18} />
            Shortcuts<kbd>?</kbd>
          </button>
          <button onClick={() => modal('settings')}>
            <Settings2 size={18} />
            Settings
          </button>
        </div>
      </aside>
      <div className="work" inert={mobile}>
        <header className="app-top">
          <button
            className="show-rail icon-btn"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            aria-expanded={mobile}
            onClick={toggle}
          >
            <Menu size={20} />
          </button>
          <nav aria-label="Study modes" className="mode-switch">
            {modes.map(([k, label, Icon]) => (
              <button key={k} aria-pressed={variant === k} onClick={() => go(k)}>
                <Icon size={16} />
                {label}
              </button>
            ))}
          </nav>
          <div className="row top-end">
            <button
              className="icon-btn top-search"
              aria-label="Search workspace"
              onClick={() => modal('search')}
            >
              <Search size={18} />
            </button>
            <TimerButton />
            <span className="top-divider" />
            <button
              className="btn primary new-button"
              title="New"
              aria-label="New"
              onClick={() => modal('create')}
            >
              <Plus size={18} />
              <span>New</span>
              <ChevronDown size={14} />
            </button>
          </div>
        </header>
        <TourRibbon />
        {status === 'conflict' || status === 'failed' ? (
          <div role="alert" className="storage-error row">
            <TriangleAlert size={17} />
            {status === 'conflict'
              ? 'Another tab saved changes. Export your unsaved work before reloading.'
              : 'Couldn’t save. Check browser storage or export a backup.'}
            <button className="btn small-btn" onClick={() => modal('settings')}>
              Backup
            </button>
            {status === 'failed' && (
              <button className="btn small-btn" onClick={store.retry}>
                Retry
              </button>
            )}
          </div>
        ) : null}
        <main
          id="main"
          className={'view-' + page}
          key={page === 'notes' ? page : page + '-' + id}
          data-active={active}
        >
          {children}
        </main>
      </div>
    </div>
  )
}
