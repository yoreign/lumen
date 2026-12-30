import { TimerButton } from './FocusClock'
import { activeMap } from './maps/workspace'
import { trial, assetUrl } from './edition'
import { getPalette, watchAppearance } from './appearance'
import { pendingChecks } from './lab/records'
import { TourRibbon } from './tour/run'
import { useGuide } from './tour/useGuide'
import { draftCount, watchDraftCount } from './drafts'
import { modifierKey } from './utils'
import { useMemo, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  Home,
  Map as MapIcon,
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
  TriangleAlert,
  ChevronDown,
} from 'lucide-react'
import { color, tagsOf, useWorkspace } from './context'
import './shell.css'

const nav = [
  ['desk', 'Home', Home],
  ['library', 'Library', LibraryBig],
  ['notes', 'Notes', NotebookPen],
  ['atlas', 'Connections', Waypoints],
  ['maps', 'Maps', MapIcon],
  ['cards', 'Flashcards', Layers],
] as const
const modes = [
  ['desk', 'Desk', LayoutDashboard],
  ['atlas', 'Atlas', Waypoints],
  ['flow', 'Flow', Moon],
  ['studio', 'Studio', PanelsTopLeft],
] as const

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
  const guide = useGuide()
  const map = activeMap({ page, id, data })
  const variant =
    page === 'maps'
      ? 'atlas'
      : page === 'bridge'
        ? 'flow'
        : page === 'tour' || page === 'compare'
          ? undefined
          : page === 'discover'
            ? 'atlas'
            : page === 'atlas' || page === 'flow' || page === 'studio'
              ? page
              : 'desk'
  const { status, disconnected } = store.snapshot()
  const unfinished = useSyncExternalStore(watchDraftCount, draftCount)
  const palette = useSyncExternalStore(watchAppearance, getPalette)
  const draftLabel =
    unfinished + ' unfinished ' + (unfinished === 1 ? 'draft' : 'drafts') + ' in this tab'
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
            <img
              src={assetUrl(palette === 'moonlight' ? '/moonlight.svg' : '/sun.svg')}
              width={33}
              height={33}
              alt=""
            />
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
          <TimerButton mobile onOpen={() => setMobile(false)} />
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
              <button
                key={k}
                aria-pressed={variant === k}
                title={
                  map && k !== 'desk'
                    ? label + ' · ' + map.title
                    : guide.note
                      ? 'Open ' + label + ' with ' + guide.note.title
                      : undefined
                }
                onClick={() => {
                  if (map && k !== 'desk')
                    go(k === 'atlas' ? 'maps' : k === 'flow' ? 'bridge' : 'studio', map.id)
                  else if (guide.note) guide.start(k)
                  else go(k)
                }}
              >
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
              title={unfinished ? 'Resume ' + draftLabel : 'New'}
              aria-label="New"
              aria-describedby={unfinished ? 'new-drafts' : undefined}
              onClick={() => modal('create')}
            >
              <Plus size={18} />
              <span>New</span>
              {!!unfinished && (
                <strong
                  className="draft-count"
                  aria-hidden="true"
                  data-count={unfinished > 99 ? '99+' : unfinished}
                />
              )}
              <ChevronDown size={14} />
            </button>
            {!!unfinished && (
              <span id="new-drafts" className="sr-only">
                {draftLabel}
              </span>
            )}
          </div>
        </header>
        {trial && (
          <div className="trial-bar">
            <span>
              <strong>Temporary trial</strong> · Reloading clears this library.
            </span>
            <button onClick={() => modal('settings')}>Backup options</button>
          </div>
        )}
        <TourRibbon />
        {status === 'saving' && <PendingSave />}
        {status === 'conflict' || status === 'failed' ? (
          <div role="alert" className="storage-error row">
            <TriangleAlert size={17} />
            {disconnected
              ? 'This tab lost its library connection. Export unsaved work before reopening the latest version.'
              : status === 'conflict'
                ? 'Another tab saved changes. Export your unsaved work before reloading.'
                : 'Couldn’t save. Check browser storage or export a backup.'}
            <button className="btn small-btn" onClick={() => modal('settings')}>
              Backup
            </button>
            {status === 'failed' && !disconnected && (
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

// Keep transient writes out of the way. Surface a real wait before the
// learner closes this tab, even when editing on a compact screen.
function PendingSave() {
  const [visible, set] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => set(true), 350)
    return () => clearTimeout(timer)
  }, [])
  return visible ? (
    <span role="status" className="pending-save">
      Saving… Keep this tab open.
    </span>
  ) : null
}
