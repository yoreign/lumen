import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Ellipsis, Plus, Search } from 'lucide-react'
import KeyGuide from './KeyGuide'
import { drafts, transientOnly } from '../drafts'
import { modifierKey } from '../utils'
import { useBookSearch, type Scan } from '../bookSearch'
import { latest, pendingAnswer } from '../recentNotes'
import { useWorkspace } from '../context'
import Modal from '../Modal'
import {
  captureActions,
  workspaceActions,
  resultAction,
  passageAction,
  type Action,
} from './paletteActions'
import { parseQuery, scopedQuery, scopes, useWorkspaceSearch } from './useWorkspaceSearch'
import type { Scope, Hit } from './workspaceSearch'
import './commands.css'

// Search and capture need to accept input before the larger secondary
// dialogs, Markdown renderer and book parsers have arrived.
export default function Commands({ kind }: { kind: 'search' | 'create' | 'help' }) {
  const { show } = useWorkspace()
  if (kind !== 'help') return <Palette create={kind === 'create'} />
  return (
    <Modal kind={kind} dismiss={() => show(null)}>
      <KeyGuide />
    </Modal>
  )
}

const pageSize = 40
function stepFrom(position: number, delta: number, total: number) {
  return Math.abs(delta) === 1
    ? (position + delta + total) % total
    : Math.max(0, Math.min(total - 1, position + delta))
}
type Menu = { label: string; detail?: string; choices: Action[]; previous: number }
function Palette({ create }: { create: boolean }) {
  const w = useWorkspace()
  const { data, store } = w
  const [q, setQ] = useState('')
  const [cursor, move] = useState(0)
  const [menu, open] = useState<Menu>()
  const input = useRef<HTMLInputElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const backToSearch = useRef(false)
  const { scan, start, stop, clear } = useBookSearch(data.books, store.getBlob)
  const { scope, term } = parseQuery(q)
  const canScan = !!(term && term.length <= 256 && data.books.length)
  const status = store.snapshot().status
  const held = useMemo(() => drafts(), [data, status])
  const captures = useMemo(() => captureActions(w, held), [w, held])
  const commands = useMemo(() => workspaceActions(w, captures), [w, captures])
  // Only text participates in matching. Read the latest action callbacks on
  // invocation, without restarting a long query on an unrelated clock tick.
  const labels = useMemo(
    () => commands.map(({ label, detail, aliases }) => ({ label, detail, aliases })),
    [data, held, w.page],
  )
  const hidden = pendingAnswer(data)
  const recent = useMemo<Hit[]>(
    () =>
      create
        ? []
        : latest(data.notes, hidden ? 6 : 5)
            .filter((n) => n.id !== hidden)
            .slice(0, 5)
            .map((item) => ({ kind: 'note', item })),
    [create, data.notes, hidden],
  )
  const defaults = scope === 'all' && !term
  const { request, rows, loading } = useWorkspaceSearch(
    data,
    labels,
    scope,
    term,
    create || defaults || !!scan,
  )
  type Waiting = { request: typeof request; steps: number[]; more?: boolean }
  const pending = useRef<Waiting | undefined>(undefined)
  function queue() {
    if (!pending.current || pending.current.request !== request) pending.current = { request, steps: [] }
    return pending.current
  }
  const total = menu
    ? menu.choices.length
    : scan
      ? scan.hits.length
      : create
        ? captures.length
        : defaults
          ? commands.length + recent.length
          : rows.length
  const position = total ? ((cursor % total) + total) % total : 0
  const first = Math.floor(position / pageSize) * pageSize
  function actionAt(i: number): Action {
    if (menu) return menu.choices[i]
    if (scan) return passageAction(w, scan.hits[i])
    if (create) return captures[i]
    if (defaults && i < commands.length) return commands[i]
    return resultAction(w, defaults ? recent[i - commands.length] : rows[i], commands)
  }
  const visible = Array.from({ length: Math.min(pageSize, total - first) }, (_, i) =>
    actionAt(first + i),
  )
  const active = visible[position - first]
  function query(next: string) {
    pending.current = undefined
    if (scan) clear()
    setQ(next)
    move(0)
  }
  function narrow(next: Scope) {
    query(scopedQuery(next, term))
    input.current?.focus()
  }
  function toggleScan() {
    pending.current = undefined
    move(0)
    input.current?.focus()
    if (scan) clear()
    else if (canScan) start(term)
  }
  function more(choice: Action, previous: number) {
    if (!choice.more) return
    open({ label: choice.label, detail: choice.detail, choices: choice.more(), previous })
    move(0)
  }
  function closeMenu() {
    backToSearch.current = true
    move(menu?.previous ?? 0)
    open(undefined)
  }
  function activate(alternate: boolean, index = position) {
    if (loading) {
      queue().more = alternate
      return
    }
    if (!total) return
    const choice = actionAt(index)
    if (alternate) more(choice, index)
    else choice.run()
  }
  // Apply rapid motions once the result count is known. A changed query,
  // focus or library cancels any pending selection and Enter.
  useLayoutEffect(() => {
    if (loading || !pending.current) return
    const waiting = pending.current
    pending.current = undefined
    if (!total || waiting.request !== request || document.activeElement !== input.current) return
    const index = waiting.steps.reduce((i, delta) => stepFrom(i, delta, total), position)
    move(index)
    if (waiting.more !== undefined) activate(waiting.more, index)
  })
  useLayoutEffect(() => {
    const row = container.current?.querySelector<HTMLButtonElement>('.palette-row.selected')
    if (menu || create) row?.focus({ preventScroll: true })
    else if (backToSearch.current) {
      backToSearch.current = false
      input.current?.focus({ preventScroll: true })
    }
    row?.scrollIntoView({ block: 'nearest' })
  }, [position, menu, create, q, loading, !!scan, total > 0])

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || e.target instanceof HTMLSelectElement) return
    if (menu && (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'ArrowLeft')) {
      e.preventDefault()
      if (!e.repeat) closeMenu()
      return
    }
    if (e.metaKey || e.ctrlKey) {
      if (!menu && !create && canScan && e.key === 'Enter') {
        e.preventDefault()
        if (!e.repeat) toggleScan()
      }
      return
    }
    if (e.altKey) return
    if (create || menu) {
      const quick = visible.find((a) => a.key === e.key.toUpperCase())
      if (quick) {
        e.preventDefault()
        if (!e.repeat) quick.run()
        return
      }
    }
    if (e.key === 'Enter' && (!(e.target instanceof HTMLButtonElement) || e.shiftKey)) {
      e.preventDefault()
      if (!e.repeat) activate(e.shiftKey)
      return
    }
    const delta =
      e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowUp'
          ? -1
          : e.key === 'PageDown'
            ? pageSize
            : e.key === 'PageUp'
              ? -pageSize
              : 0
    if (!delta || (!total && !loading)) return
    e.preventDefault()
    if (loading) {
      const waiting = queue()
      if (waiting.more === undefined) waiting.steps.push(delta)
      return
    }
    const next = stepFrom(position, delta, total)
    move(next)
    if (e.target instanceof HTMLButtonElement) {
      const target = container.current?.querySelectorAll<HTMLButtonElement>('.palette-row')[next - first]
      if (target) target.focus()
      else input.current?.focus()
    }
  }

  return (
    <Modal
      kind={create ? 'create' : 'search'}
      dismiss={() => w.show(null)}
      cancel={menu ? closeMenu : undefined}
    >
      <div className="palette" ref={container} onKeyDown={keys} tabIndex={-1}>
        {menu ? (
          <div className="row palette-heading">
            <button className="icon-btn" onClick={closeMenu} aria-label="Back to search">
              <ArrowLeft size={18} />
            </button>
            <div className="grow">
              <div className="truncate">{menu.label}</div>
              <small className="muted truncate">{menu.detail}</small>
            </div>
          </div>
        ) : create ? (
          <>
            <h2>Create</h2>
            {!!held.length && (
              <p className="palette-recovery">
                {held.length === 1 ? '1 unfinished draft' : held.length + ' unfinished drafts'} ·{' '}
                {transientOnly() ? 'Save before reloading' : 'Save before closing this tab'}
              </p>
            )}
          </>
        ) : (
          <>
            <label className="row">
              <Search size={20} />
              <input
                autoFocus
                ref={input}
                placeholder="Find a note, card, book or action…"
                aria-label="Search workspace"
                aria-describedby="search-help"
                value={q}
                onChange={(e) => query(e.target.value)}
                onBlur={() => {
                  pending.current = undefined
                }}
              />
            </label>
            <span id="search-help" className="sr-only">
              Type a phrase or use a prefix like note, then a colon. Up and down arrows select. Enter
              opens. Shift Enter shows more actions when available.
            </span>
            {!scan && <ScopePicker scope={scope} narrow={narrow} />}
            {canScan && (
              <InsideBooks
                scan={scan}
                toggleScan={toggleScan}
                stop={() => {
                  stop()
                  input.current?.focus()
                }}
              />
            )}
          </>
        )}
        {!create && (
          <span className="sr-only" role="status" aria-atomic="true">
            {active
              ? [
                  active.label.slice(0, 180),
                  active.detail?.slice(0, 140),
                  active.hit?.source.quote,
                  position + 1 + ' of ' + total,
                  active.more && 'More actions available',
                ]
                  .filter(Boolean)
                  .join('. ')
              : loading
                ? 'Searching your library'
                : !scan
                  ? 'No results'
                  : ''}
          </span>
        )}
        <div className="palette-list">
          {visible.map((choice, i) => {
            const at = first + i
            const { label, detail, icon: Icon, run, key, hit } = choice
            const current = at === position
            return (
              <div key={at} className={'palette-entry' + (current ? ' current' : '')}>
                <button
                  className={'palette-row' + (current ? ' selected' : '')}
                  onClick={run}
                  onFocus={() => move(at)}
                  tabIndex={current ? 0 : -1}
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
                    <span className="palette-text">
                      <span className="truncate">{label}</span>
                      {detail && <small className="truncate">{detail}</small>}
                    </span>
                  )}
                  {key && (create || menu) && <kbd aria-hidden={!!menu}>{key}</kbd>}
                </button>
                {choice.more && (
                  <button
                    className="icon-btn palette-more"
                    title={'More actions for ' + label.slice(0, 95) + ' (Shift + Enter)'}
                    aria-label={'More actions for result ' + (at + 1)}
                    onFocus={() => move(at)}
                    tabIndex={current ? 0 : -1}
                    onClick={() => more(choice, at)}
                  >
                    <Ellipsis size={17} />
                  </button>
                )}
              </div>
            )
          })}
          {loading && <p className="empty-state">Searching your library…</p>}
          {!total && scan && (
            <div className="empty-state">
              {scan.state === 'searching'
                ? 'Looking through your books…'
                : scan.state === 'stopped'
                  ? 'Search stopped.'
                  : 'No matching passages. Try a shorter phrase. Scans without a text layer aren’t searchable.'}
            </div>
          )}
          {!total && !scan && !loading && (
            <div className="empty-state">
              <p>No matches found.</p>
              {scope !== 'all' ? (
                <button className="btn" onClick={() => narrow('all')}>
                  Search everything
                </button>
              ) : (
                <button className="btn" onClick={() => w.edit({ title: term })}>
                  <Plus size={16} />
                  Create a note
                </button>
              )}
            </div>
          )}
        </div>
        {total > (create ? pageSize : 0) && (
          <div className="between palette-footer">
            <div className="row">
              {total > pageSize && (
                <button
                  className="icon-btn"
                  aria-label="Previous results"
                  disabled={!first}
                  onClick={() => {
                    move(first - pageSize)
                    input.current?.focus()
                  }}
                >
                  <ChevronLeft size={15} />
                </button>
              )}
              <span>
                {position + 1} of {total}
              </span>
              {total > pageSize && (
                <button
                  className="icon-btn"
                  aria-label="Next results"
                  disabled={first + pageSize >= total}
                  onClick={() => {
                    move(first + pageSize)
                    input.current?.focus()
                  }}
                >
                  <ChevronRight size={15} />
                </button>
              )}
            </div>
            {menu ? (
              <button className="inline-action" onClick={closeMenu}>
                <kbd>Esc</kbd> Back
              </button>
            ) : active?.more ? (
              <button className="inline-action" onClick={() => more(active, position)}>
                <kbd>Shift ↵</kbd> More actions
              </button>
            ) : (
              <span className="row">
                <kbd>↑ ↓</kbd> Select <kbd>↵</kbd> Open
              </span>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

function ScopePicker({ scope, narrow }: { scope: Scope; narrow: (s: Scope) => void }) {
  return (
    <div className="palette-filters">
      <div className="row" role="group" aria-label="Filter search">
        {scopes.map(([key, label]) => (
          <button
            key={key}
            title={key === 'all' ? 'Search everything' : 'Type ' + scopedQuery(key, '')}
            aria-pressed={scope === key}
            onClick={() => narrow(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="between">
        <span>Search in</span>
        <select aria-label="Search in" value={scope} onChange={(e) => narrow(e.target.value as Scope)}>
          {scopes.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

function InsideBooks({
  scan,
  toggleScan,
  stop,
}: {
  scan: Scan | undefined
  toggleScan: () => void
  stop: () => void
}) {
  return (
    <>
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
              <button className="btn small-btn" onClick={stop}>
                Stop
              </button>
            )}
          </>
        ) : (
          <small>PDF & EPUB</small>
        )}
      </div>
      {scan && scan.failed > 0 && (
        <p className="scan-warning">
          {scan.failed} {scan.failed === 1 ? 'book' : 'books'} could not be fully read.
        </p>
      )}
    </>
  )
}
