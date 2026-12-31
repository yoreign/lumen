import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { Check, ChevronDown, Clock3, FilePenLine, Menu, Plus, Search, TriangleAlert } from 'lucide-react'
import { TimerButton } from './FocusClock'
import { trial, assetUrl } from './edition'
import { getPalette, watchAppearance } from './appearance'
import { TourRibbon } from './tour/run'
import { draftCount, watchDraftCount } from './drafts'
import { modifierKey } from './utils'
import { useWorkspace } from './context'
import { focusDestination, Sidebar, workspaceTitle } from './navigation/Sidebar'
import './shell.css'

const compactKey = 'lumen-compact-sidebar'
function initialCompact() {
  try {
    return !trial && localStorage.getItem(compactKey) === '1'
  } catch {
    return false
  }
}

export default function Shell({ children, list }: { children: ReactNode; list: string }) {
  const { go, page, id, show, store, active } = useWorkspace()
  const [compact, setCompact] = useState(initialCompact)
  const [drawer, setDrawer] = useState(false)
  const close = useCallback(() => setDrawer(false), [])
  const { status, disconnected } = store.snapshot()
  const saving = status === 'saving'
  const unfinished = useSyncExternalStore(watchDraftCount, draftCount)
  const palette = useSyncExternalStore(watchAppearance, getPalette)
  const draftStatus = unfinished + (unfinished === 1 ? ' draft in tab' : ' drafts in tab')
  const draftLabel =
    unfinished + ' unfinished ' + (unfinished === 1 ? 'draft' : 'drafts') + ' in this tab'
  useLayoutEffect(() => {
    close()
    document.querySelector('main')?.scrollTo(0, 0)
  }, [page, id, close])
  function toggle() {
    setCompact(!compact)
    if (trial) return
    try {
      localStorage.setItem(compactKey, compact ? '0' : '1')
    } catch {
      // A private window can still use the compact layout for this visit.
    }
  }
  return (
    <div className={'shell' + (compact ? ' compact' : '')}>
      <button className="skip-to-main" onClick={() => document.getElementById('main')?.focus()}>
        Skip to content
      </button>
      <Sidebar list={list} drawer={drawer} close={close} compact={compact} toggle={toggle} />
      <div className="work">
        <header className="app-top">
          <button
            className="show-rail icon-btn"
            title="Open navigation"
            aria-label="Toggle sidebar"
            aria-haspopup="dialog"
            aria-expanded={drawer}
            aria-controls="sidebar"
            onClick={() => setDrawer(true)}
          >
            <Menu size={21} />
          </button>
          <button
            className="mobile-brand"
            title="Go to Desk"
            onClick={(event) => {
              go('desk')
              focusDestination(event, 'desk')
            }}
          >
            <img
              src={assetUrl(palette === 'moonlight' ? '/moonlight.svg' : '/sun.svg')}
              width={24}
              height={24}
              alt=""
            />
            Lumen
          </button>
          <button
            className="search-launch"
            aria-label="Search workspace"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+k Meta+k"
            title="Search workspace"
            onClick={() => show({ kind: 'search' })}
          >
            <Search size={18} />
            <span className="truncate">Search workspace</span>
            <kbd aria-hidden="true" data-shortcut={modifierKey + ' K'} />
          </button>
          <div className="row top-end">
            {!trial && !disconnected && (saving || status === 'saved') && (
              <button
                className="local-state"
                onClick={() =>
                  show(
                    unfinished
                      ? { kind: 'create', focusDrafts: true }
                      : { kind: 'settings', section: 'backups' },
                  )
                }
                title={
                  saving
                    ? 'Saving in this browser. Keep this tab open.'
                    : unfinished
                      ? 'Resume your drafts and save before closing this tab.'
                      : 'Saved in this browser. Open backup options.'
                }
                aria-label={
                  (saving ? 'Saving library' : unfinished ? draftStatus : 'Library saved') +
                  (unfinished ? '. Resume drafts before closing this tab' : '. Open backup options')
                }
                aria-busy={saving}
                aria-haspopup="dialog"
              >
                <span aria-hidden>
                  {unfinished ? <FilePenLine size={15} /> : <Check size={15} />}
                  {unfinished ? draftStatus : 'Library saved'}
                </span>
                <span aria-hidden>
                  <Clock3 size={15} /> Saving…
                </span>
              </button>
            )}
            <TimerButton />
            <span className="top-divider" />
            <button
              className="btn primary new-button"
              title={unfinished ? 'Resume ' + draftLabel : 'New'}
              aria-label="New"
              aria-describedby={unfinished ? 'new-drafts' : undefined}
              onClick={() => show({ kind: 'create' })}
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
            <button onClick={() => show({ kind: 'settings', section: 'backups' })}>
              Backup options
            </button>
          </div>
        )}
        <TourRibbon />
        {saving && <PendingSave />}
        {status === 'conflict' || status === 'failed' ? (
          <div role="alert" className="storage-error row">
            <TriangleAlert size={17} />
            {disconnected
              ? 'This tab lost its library connection. Export unsaved work before reopening the latest version.'
              : status === 'conflict'
                ? 'Another tab saved changes. Export your unsaved work before reloading.'
                : 'Couldn’t save. Check browser storage or export a backup.'}
            <button
              className="btn small-btn"
              onClick={() => show({ kind: 'settings', section: 'backups' })}
            >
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
          aria-label={workspaceTitle(page, list)}
          tabIndex={-1}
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
