import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  Search,
} from 'lucide-react'
import KeyGuide from './KeyGuide'
import { drafts, transientOnly } from '../drafts'
import { modifierKey } from '../utils'
import { useBookSearch, type Scan } from '../bookSearch'
import { listShelves, shelved, shelfNames } from '../library/shelves'
import type { Book } from '../types'
import { latest } from '../recentNotes'
import { useVisibility } from '../assistant/visibility'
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
export default function Commands({
  kind,
  focusDrafts,
}: {
  kind: 'search' | 'create' | 'help'
  focusDrafts?: boolean
}) {
  const { show } = useWorkspace()
  if (kind !== 'help') return <Palette create={kind === 'create'} focusDrafts={focusDrafts} />
  return (
    <Modal kind={kind} label="Keyboard shortcuts" dismiss={() => show(null)}>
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
function Palette({ create, focusDrafts }: { create: boolean; focusDrafts?: boolean }) {
  const w = useWorkspace()
  const { data, store } = w
  const [q, setQ] = useState('')
  const prefix = useRef(false)
  const [menu, open] = useState<Menu>()
  const input = useRef<HTMLInputElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const backToSearch = useRef(false)
  const picker = useRef<HTMLSelectElement>(null)
  const [shelf, setShelf] = useState<string | null>('')
  // Keep the original scan order, including books on more than one shelf.
  const books = useMemo(
    () =>
      shelf === ''
        ? data.books
        : data.books.filter((b) => (shelf === null ? !shelfNames(b.shelves).length : shelved(b, shelf))),
    [data.books, shelf],
  )
  const { scan, start, stop, clear } = useBookSearch(books, store.getBlob)
  const { scope, term } = parseQuery(q)
  const canScan = !!(term && term.length <= 256 && data.books.length)
  const status = store.snapshot().status
  const held = useMemo(() => drafts(), [data, status])
  const { actions: captures, firstDraft } = useMemo(() => captureActions(w, held), [w, held])
  const [cursor, move] = useState(() => (focusDrafts && held.length ? firstDraft : 0))
  const commands = useMemo(() => workspaceActions(w, captures), [w, captures])
  // Only text participates in matching. Read the latest action callbacks on
  // invocation, without restarting a long query on an unrelated clock tick.
  const labels = useMemo(
    () => commands.map(({ label, detail, aliases }) => ({ label, detail, aliases })),
    [data, held, w.page],
  )
  const allowed = useVisibility()
  const recent = useMemo<Hit[]>(
    () =>
      create ? [] : latest(data.notes.filter(allowed.note)).map((item) => ({ kind: 'note', item })),
    [create, data.notes, allowed],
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
  // Only a shelf change during a scan should restart it. start aborts the old
  // scan and publishes empty results for the new books before the next paint.
  useLayoutEffect(() => {
    if (!scan) return
    move(0)
    start(term)
  }, [shelf])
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
  function jumpToDrafts() {
    // The first draft is on the first page, even when the current result
    // is on a later one. Focusing also works if it was already selected.
    const row = container.current?.querySelector<HTMLButtonElement>('[data-first-draft]')
    if (row) row.focus()
    else move(firstDraft)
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
    if (e.nativeEvent.isComposing) return
    const chord = prefix.current
    if (!e.repeat) prefix.current = false
    const choosingShelf = e.target === picker.current
    if (e.target instanceof HTMLSelectElement && !choosingShelf) return
    if (menu && (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'ArrowLeft')) {
      e.preventDefault()
      if (!e.repeat) closeMenu()
      return
    }
    if (e.metaKey || e.ctrlKey) {
      if (!menu && !create && canScan && e.key === 'Enter') {
        e.preventDefault()
        if (e.repeat) return
        if (choosingShelf && (scan || e.shiftKey)) input.current?.focus()
        else if (e.shiftKey) picker.current?.focus()
        else toggleScan()
      }
      return
    }
    if (e.altKey || choosingShelf) return
    if (create || menu) {
      const key = e.key.toUpperCase()
      if (create && key === 'G') {
        e.preventDefault()
        prefix.current = true
        return
      }
      const quick = (create ? captures : visible).find(
        (a) => a.key === key || (chord && a.key === 'G ' + key),
      )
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
            <h2>{held.length ? 'Create or resume' : 'Create'}</h2>
            {!!held.length && (
              <div className="palette-recovery">
                <button type="button" onClick={jumpToDrafts} title="Jump to drafts">
                  {held.length === 1 ? '1 unfinished draft' : held.length + ' unfinished drafts'}
                  <ArrowDown size={14} />
                </button>
                <span>{transientOnly() ? 'Save before reloading' : 'Save before closing this tab'}</span>
              </div>
            )}
          </>
        ) : (
          <>
            <label className="row">
              <Search size={20} />
              <input
                autoFocus
                ref={input}
                placeholder="Search workspace…"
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
              opens. Shift Enter shows more actions when available. {modifierKey} Enter searches inside
              books. {modifierKey} Shift Enter selects a shelf when available.
            </span>
            {!scan && <ScopePicker scope={scope} narrow={narrow} />}
            {canScan && (
              <InsideBooks
                scan={scan}
                books={data.books}
                shelf={shelf}
                picker={picker}
                choose={setShelf}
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
                  active.previewPlace && 'Opens in preview',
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
                  data-first-draft={create && at === firstDraft ? '' : undefined}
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
                    <span
                      className={
                        choice.previewPlace || choice.showContext
                          ? 'palette-text palette-place'
                          : 'palette-text'
                      }
                    >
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
              <p>
                {scope === 'bookmark' && !term
                  ? 'No bookmarks yet. Press B while reading to save your place.'
                  : 'No matches found.'}
              </p>
              {scope !== 'all' ? (
                <button className="btn" onClick={() => narrow('all')}>
                  Search everything
                </button>
              ) : (
                <button className="btn" onClick={() => w.edit({ title: term })}>
                  <Plus size={16} />
                  Create main note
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
                <kbd>↑ ↓</kbd> Select <kbd>↵</kbd> {active?.previewPlace ? 'Preview' : 'Open'}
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
  books,
  shelf,
  picker,
  choose,
  toggleScan,
  stop,
}: {
  scan: Scan | undefined
  books: Book[]
  shelf: string | null
  picker: RefObject<HTMLSelectElement | null>
  choose: (shelf: string | null) => void
  toggleScan: () => void
  stop: () => void
}) {
  const options = useMemo(() => {
    const { names, unfiled } = listShelves(books)
    return [
      { key: '', name: 'All books', count: books.length },
      ...names,
      ...(names.length && unfiled ? [{ key: null, name: 'No shelf', count: unfiled }] : []),
    ]
  }, [books])
  const index = options.findIndex((s) => s.key === shelf)
  const count = options[index]?.count ?? 0
  return (
    <>
      <div className="search-books">
        <button
          className="inline-action"
          onClick={toggleScan}
          aria-describedby={scan ? undefined : 'scan-count'}
          title={scan ? 'Return to workspace results' : 'Show up to 100 matching pages or sections'}
        >
          <BookOpen size={16} />
          {scan ? 'Back to workspace' : 'Search inside books'}
          <kbd aria-hidden="true">{modifierKey} ↵</kbd>
        </button>
        {options.length > 1 && (
          <label className="scan-shelf">
            Shelf
            <select
              ref={picker}
              aria-label="Shelf for book search"
              aria-describedby="scan-count"
              aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
              title={'Choose a shelf (' + modifierKey + ' Shift Enter)'}
              value={index}
              onChange={(e) => choose(options[Number(e.target.value)].key)}
            >
              {options.map(({ key, name }, i) => (
                <option key={key ?? ' '} value={i}>
                  {key === 'all books' || key === 'no shelf' ? 'Shelf “' + name + '”' : name}
                </option>
              ))}
            </select>
          </label>
        )}
        <small className="scan-count" id="scan-count" aria-live="polite" aria-atomic="true">
          {count} {count === 1 ? 'book' : 'books'}
        </small>
        {scan && (
          <div className="scan-progress between">
            <small role="status">
              {scan.state === 'limit'
                ? 'Limit reached · first ' + scan.hits.length + ' matching pages'
                : scan.progress}
            </small>
            {scan.state === 'searching' && (
              <button className="btn small-btn" onClick={stop}>
                Stop
              </button>
            )}
          </div>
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
