import { separateMapSources } from './maps/legacy'
import { DeletedEntries, historyTitle } from './zettel/DeletedEntries'
import { sourcesOf } from './zettel/references'
import { searchDescriptions } from './descriptions'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Copy, History, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useWorkspace } from './context'
import { afterSave, detachChangedEdits } from './drafts'
import { indexNotes, normalize } from './links'
import { isMember } from './maps/model'
import { changesReferences, deletionFor, restoredTitle, restoreVersion, sameContent } from './versions'
import { roleNames, roleOf, isCapture, inInbox, noteLabel } from './zettel/roles'
import './history.css'

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
const filters = { note: 'This note', all: 'All changes', deleted: 'Deleted notes' } as const
type Filter = keyof typeof filters

export default function NoteHistory({ id }: { id?: string }) {
  const { data, store, write, show, openNote, toast } = useWorkspace()
  const [recovery, viewRecovery] = useState(false)
  const [filter, setFilter] = useState<Filter>(id ? 'note' : 'all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const history = data.noteHistory ?? []
  const live = useMemo(() => new Map(data.notes.map((n) => [n.id, n])), [data.notes])
  function destination(id: string) {
    const target = live.get(id)
    return target ? noteLabel(target, data.books) : 'Removed note'
  }
  const matches = useMemo(() => {
    const q = normalize(query)
    const deleted = new Set<string>()
    return history.filter(({ kind, note, incomingDescriptions }) => {
      const current = live.get(note.id)
      if (filter === 'note' && note.id !== id) return false
      if (filter === 'deleted') {
        if (current || kind !== 'delete' || deleted.has(note.id)) return false
        deleted.add(note.id)
      }
      return (
        !q ||
        [
          historyTitle(note),
          noteLabel(note, data.books),
          current?.title,
          note.body,
          note.question,
          ...sourcesOf(note).map((s) => s.quote),
          searchDescriptions(note),
          ...(incomingDescriptions?.flatMap(({ description }) => [
            description.label,
            description.reason,
          ]) ?? []),
          ...note.tags,
        ].some((text) => text && normalize(text).includes(q))
      )
    })
  }, [history, filter, query, live, id, data.books])
  const version = matches.find((v) => v.id === selected) ?? matches[0]
  const note = version?.note
  const current = note && live.get(note.id)
  const same = current && sameContent(current, note)
  const redirected = same && changesReferences(data.notes, version)
  const unchanged = same && !redirected
  const reference = note?.role === 'reference' && !!note.source
  const { status } = store.snapshot()
  const blocked = status === 'failed' || status === 'conflict'

  if (recovery) return <DeletedEntries back={() => viewRecovery(false)} />

  function navigate(e: KeyboardEvent) {
    if (e.metaKey || e.altKey || e.ctrlKey || e.nativeEvent.isComposing) return
    const typing = e.target === search.current
    if (!typing && e.key === '/') {
      e.preventDefault()
      search.current?.focus()
      return
    }
    if (!version) return
    // Keep arrow keys available for scrolling the preview. J/K also work
    // from the filters and action buttons, except while typing a query.
    const arrows = typing || list.current?.contains(e.target as Node)
    const forward = (arrows && e.key === 'ArrowDown') || (!typing && e.key === 'j')
    const back = (arrows && e.key === 'ArrowUp') || (!typing && e.key === 'k')
    if (!forward && !back && !(typing && e.key === 'Enter')) return
    e.preventDefault()
    const index = typing
      ? back
        ? matches.length - 1
        : 0
      : Math.max(0, Math.min(matches.length - 1, matches.indexOf(version) + (forward ? 1 : -1)))
    setSelected(matches[index].id)
    list.current?.querySelectorAll('button')[index]?.focus()
  }

  function restore(copy = false) {
    const title = restoredTitle(data.notes, note, copy)
    const renamed = !copy && title !== note.title
    const lastTitle = !copy && !current ? deletionFor(data, version)?.note.title : undefined
    const claimed = lastTitle && indexNotes(data.notes).byName.has(normalize(lastTitle))
    const mapStatus =
      current || !data.boards?.some((b) => isMember(b, note.id))
        ? ''
        : isCapture(note)
          ? ' Earlier outline steps will return to Sources and ideas in Studio.'
          : copy
            ? ' A copy won’t reconnect missing map steps.'
            : ' Existing map steps reconnect to this note.'
    const label = copy ? 'Save copy' : current ? 'Restore version' : 'Restore note'
    const details = copy
      ? 'The copy will be a separate note. Existing notes and flashcards will stay in place.'
      : current
        ? 'The current version of “' +
          noteLabel(current, data.books) +
          '” will go into history.' +
          (redirected ? ' This restores the original links where possible.' : '')
        : 'Surviving manual links and flashcards that are still unlinked will reconnect.' +
          (claimed
            ? ' Links written as [[' + lastTitle + ']] still point to the note using that title.'
            : '')
    show({
      kind: 'confirm',
      title: label + '?',
      description:
        (renamed ? 'The old title is in use. ' : '') +
        (reference && !historyTitle(note)
          ? 'Restore this reference entry? '
          : (copy ? 'Save a copy as “' : 'Restore as “') + title + '”. ') +
        details +
        ' Reference links you removed stay unlinked.' +
        mapStatus,
      label,
      action: () => {
        if (store.snapshot().data !== data)
          return toast('The library changed. Check the version again before restoring.')
        const result = restoreVersion(data, version, copy)
        const restored = separateMapSources(result.data).data
        const detached = !copy && detachChangedEdits(restored)
        write(() => restored)
        openNote(result.note.id)
        afterSave(store, () =>
          toast(
            detached
              ? 'Note restored. Unfinished edits are in New.'
              : copy
                ? 'Copy saved'
                : 'Note restored',
          ),
        )
      },
    })
  }

  function clear() {
    show({
      kind: 'confirm',
      title: 'Clear edit history?',
      description:
        'This clears earlier edits and deleted notes in this browser. Deleted reference entries have separate recovery copies. Current notes and exported backups stay intact.',
      label: 'Clear edit history',
      action: () => {
        write((d) => ({ ...d, noteHistory: undefined }))
        afterSave(store, () => toast('Note history cleared'))
      },
    })
  }

  return (
    <div className="versions" onKeyDown={navigate}>
      <header>
        <h2 className="row">
          <History size={21} /> Note history
        </h2>
        <p className="muted">Up to 50 recent changes, stored locally and included in backups.</p>
        <button className="inline-action deleted-entries" onClick={() => viewRecovery(true)}>
          <RotateCcw size={15} /> Deleted reference entries ({data.deletedEntries?.length ?? 0})
        </button>
      </header>
      <div className="versions-tools">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search note history"
            placeholder="Search versions"
            ref={search}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelected('')
            }}
          />
        </label>
        <div className="versions-filters">
          {(Object.keys(filters) as Filter[]).map(
            (key) =>
              (key !== 'note' || id) && (
                <button
                  key={key}
                  data-initial-focus={(!version && filter === key) || undefined}
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key)
                    setSelected('')
                  }}
                >
                  {filters[key]}
                </button>
              ),
          )}
        </div>
      </div>
      {version ? (
        <div className="versions-pane">
          <div className="versions-list" key={filter + query} ref={list}>
            {matches.map((v) => (
              <button
                key={v.id}
                data-initial-focus={version === v || undefined}
                aria-pressed={version === v}
                tabIndex={version === v ? 0 : -1}
                onClick={() => setSelected(v.id)}
              >
                <strong className="truncate">
                  {historyTitle(v.note) || noteLabel(v.note, data.books)}
                </strong>
                {v.note.body && <span className="truncate">{v.note.body.slice(0, 120)}</span>}
                <span>
                  {v.kind === 'delete' ? 'Deleted' : 'Edited'} · {timestamp.format(v.at)}
                </span>
              </button>
            ))}
          </div>
          <div className="versions-preview">
            <section key={version.id} tabIndex={0} aria-label="Version preview">
              <p className="muted">
                {version.kind === 'delete' ? 'Before deletion' : 'Before edit'} ·{' '}
                {timestamp.format(version.at)}
              </p>
              {historyTitle(note) && <h3>{historyTitle(note)}</h3>}
              <p className="muted">
                {roleNames[roleOf(note)]}
                {isCapture(note) &&
                  (inInbox(note) ? ' · Inbox' : note.role === 'fleeting' ? ' · Filed' : '')}
              </p>
              {redirected && (
                <p className="versions-links">
                  The text matches, but a link changed. Restore to recover the earlier destination or
                  leave the reference as plain text if that note is gone.
                </p>
              )}
              {note.tags.length > 0 && (
                <p className="muted">{note.tags.map((tag) => '#' + tag).join(' ')}</p>
              )}
              {sourcesOf(note).map((s, i) => {
                const book = data.books.find((b) => b.id === s.bookId)
                return (
                  <blockquote key={i}>
                    {s.quote}
                    <p>
                      {book
                        ? book.title + (book.format === 'pdf' ? ' · p. ' : ' · Section ') + s.page
                        : 'Source removed'}
                    </p>
                  </blockquote>
                )
              })}
              {note.question && (
                <p className="versions-body">
                  <strong>{note.question}</strong>
                </p>
              )}
              <p className="versions-body">{note.body}</p>
              {note.descriptions?.map((d) => (
                <p key={d.to} className="versions-links">
                  <b>{d.label}</b> {destination(d.to)}
                  {d.reason ? ' — ' + d.reason : ''}
                </p>
              ))}
              {note.links.length > 0 && (
                <p className="versions-links muted">
                  <b>Links</b> · {note.links.map(destination).join(' · ')}
                </p>
              )}
            </section>
            <div className="versions-actions">
              {!reference && (
                <button className="btn" disabled={blocked} onClick={() => restore(true)}>
                  <Copy size={15} /> Save copy
                </button>
              )}
              <button
                className="btn primary"
                disabled={blocked || unchanged || (reference && !current)}
                onClick={() => restore()}
              >
                <RotateCcw size={15} />{' '}
                {unchanged ? 'Current version' : current ? 'Restore version' : 'Restore note'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="versions-empty muted" role="status">
          {query
            ? 'No matching versions.'
            : filter === 'deleted'
              ? 'No deleted notes to recover.'
              : 'Earlier versions will appear here after you edit a note.'}
        </p>
      )}
      {blocked && <p role="alert">Resolve the save issue before changing note history.</p>}
      <footer className="between muted">
        <span aria-live="polite">
          {matches.length} {matches.length === 1 ? 'version' : 'versions'}
        </span>
        <span className="versions-keys">
          <kbd>J</kbd> <kbd>K</kbd> Browse <kbd>/</kbd> Search
        </span>
        {filter === 'all' && history.length > 0 && (
          <button className="inline-action" disabled={blocked} onClick={clear}>
            <Trash2 size={15} /> Clear edit history
          </button>
        )}
      </footer>
    </div>
  )
}
