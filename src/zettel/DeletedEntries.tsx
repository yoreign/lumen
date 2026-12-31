import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useWorkspace } from '../context'
import { normalize } from '../links'
import type { DeletedEntry, Note } from '../types'
import { noteLabel, titleFromText } from './roles'
import { forgetEntries, hiddenEntries, recoveryConflict, restoreEntry, type Use } from './deletion'
import { useSafeChange } from './DeletionReview'
import { hasOpenEdit } from '../drafts'

const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// Older entries could have handwritten names. History should still show the
// name being restored, but never repeat a generated excerpt or its suffix.
export function historyTitle(note: Note) {
  if (note.role !== 'reference' || !note.source) return note.title
  const { quote, page } = note.source
  const base = titleFromText(quote)
  const title = note.title.replace(/ \(\d+\)$/, '')
  const generated = base
    ? note.title === base || title === base
    : title === 'Page ' + page || title === 'Section ' + page
  return generated || note.title === note.body ? '' : note.title
}

export function DeletedEntries({ back }: { back: () => void }) {
  const { data, store, toast, openNote, show, go } = useWorkspace()
  const { save, busy, error } = useSafeChange()
  const [query, search] = useState('')
  const [focus, inspect] = useState('')
  const [clear, confirm] = useState<DeletedEntry[]>([])
  const [checked, check] = useState<string[]>([])
  const text = useRef<HTMLElement>(null)
  // A new highlight at the same exact passage may now be a hidden exercise.
  // The old title, search results and preview can all give away that passage.
  const locked = useMemo(() => {
    const hidden = hiddenEntries(data)
    const result = new Map<DeletedEntry, Use>()
    if (hidden.size)
      for (const item of data.deletedEntries ?? []) {
        const current = recoveryConflict(data, item)
        const exercise = current && hidden.get(current.id)
        if (exercise) result.set(item, exercise)
      }
    return result
  }, [data])
  const entries = useMemo(() => {
    const q = normalize(query)
    return (data.deletedEntries ?? []).filter((item) => {
      if (!q) return true
      if (locked.has(item)) return false
      const { note, bookTitle } = item
      return [note.title, note.source?.quote, note.body, bookTitle, ...note.tags].some(
        (t) => t && normalize(t).includes(q),
      )
    })
  }, [query, data.deletedEntries, locked])
  const item = entries.find((e) => e.id === focus) ?? entries[0]
  const exercise = locked.get(item)
  const selected = entries.filter((e) => checked.includes(e.id) && !locked.has(e))
  const note = item?.note
  const book = data.books.find((b) => b.id === note?.source?.bookId)
  const existing = item && !exercise ? recoveryConflict(data, item) : undefined
  const editing = !!existing && hasOpenEdit(existing.id)
  function where(e: DeletedEntry) {
    const saved = data.books.find((b) => b.id === e.note.source?.bookId)
    const title = saved?.title ?? e.bookTitle ?? 'Removed book'
    return (
      title +
      (saved?.format === 'epub' ? ' · Section ' : saved ? ' · p. ' : ' · Location ') +
      e.note.source?.page
    )
  }
  function label(e: DeletedEntry) {
    return (
      historyTitle(e.note) ||
      (e.note.source?.quote.trim()
        ? noteLabel(e.note, data.books)
        : titleFromText(e.note.body) || 'Reference entry')
    )
  }
  const location = item ? where(item) : ''
  function resume() {
    if (!exercise || store.snapshot().data !== data) return
    if (exercise.kind === 'forecast') show({ kind: 'forecast' })
    else if (exercise.kind === 'board') go('studio', exercise.id)
    else go('flow')
  }
  async function copy() {
    if (exercise || store.snapshot().data !== data) return
    try {
      await navigator.clipboard.writeText(
        [location, note.source?.quote, note.body].filter(Boolean).join('\n\n'),
      )
      toast('Entry text copied')
    } catch {
      if (text.current) {
        const range = document.createRange()
        range.selectNodeContents(text.current)
        window.getSelection()?.removeAllRanges()
        window.getSelection()?.addRange(range)
      }
      toast('Select and copy the text from the preview.')
    }
  }
  function recover() {
    if (!item || !book || editing || exercise) return
    const next = restoreEntry(data, item, !!existing)
    if (next === data) return
    const id = existing?.id ?? next.notes[next.notes.length - 1].id
    void save(next, () => {
      show(null)
      openNote(id)
      toast(existing ? 'Comment added to the current entry' : 'Reference entry restored')
    })
  }
  if (clear.some((e) => !data.deletedEntries?.includes(e) || locked.has(e)))
    return (
      <div className="stack versions-confirm">
        <h2>Review these entries again</h2>
        <p>The library or an exercise changed. Nothing was cleared.</p>
        <button
          autoFocus
          className="btn"
          onClick={() => {
            confirm([])
            check([])
          }}
        >
          Back to entries
        </button>
      </div>
    )
  if (clear.length)
    return (
      <div className="stack versions-confirm">
        <h2>
          {clear.length === 1
            ? 'Clear this entry permanently?'
            : 'Clear ' + clear.length + ' entries permanently?'}
        </h2>
        <p>
          These recovery copies and their saved citations will leave local history. Previously exported
          backups stay intact.
        </p>
        <ul>
          {clear.map((e) => (
            <li key={e.id}>
              {where(e)} · {label(e)}
            </li>
          ))}
        </ul>
        <p className="muted">This cannot be undone.</p>
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          <button autoFocus className="btn" onClick={() => confirm([])}>
            Cancel
          </button>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() =>
              void save(forgetEntries(data, clear), () => {
                confirm([])
                check([])
                toast('Recovery copies cleared')
              })
            }
          >
            Delete permanently
          </button>
        </div>
      </div>
    )
  return (
    <div className="versions recovery">
      <header>
        <button className="inline-action" onClick={back}>
          <ArrowLeft size={15} /> Note history
        </button>
        <h2>Deleted reference entries</h2>
        <p className="muted">
          Saved locally until you clear them. Full backups include these entries. Restoring an entry
          leaves earlier links and flags off.
        </p>
      </header>
      <div className="versions-tools">
        <label>
          <Search size={16} />
          <input
            autoFocus
            type="search"
            aria-label="Search deleted reference entries"
            placeholder="Search history…"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              check([])
              inspect('')
            }}
          />
        </label>
      </div>
      {item ? (
        <div className="versions-pane">
          <div className="versions-list">
            {entries.map((e) => (
              <div key={e.id} className="recovery-row">
                <input
                  type="checkbox"
                  aria-label={
                    locked.has(e) ? 'Hidden during practice' : 'Select ' + label(e) + ' · ' + where(e)
                  }
                  disabled={locked.has(e)}
                  checked={!locked.has(e) && checked.includes(e.id)}
                  onChange={(event) =>
                    check(
                      event.target.checked ? [...checked, e.id] : checked.filter((id) => id !== e.id),
                    )
                  }
                />
                <button aria-pressed={item === e} onClick={() => inspect(e.id)}>
                  <strong className="truncate">
                    {locked.has(e) ? 'Hidden during practice' : label(e)}
                  </strong>
                  <span className="truncate">{locked.get(e)?.title ?? where(e)}</span>
                  <span>{format.format(e.at)}</span>
                </button>
              </div>
            ))}
          </div>
          {exercise ? (
            <div className="versions-preview">
              <section tabIndex={0} aria-label="Deleted entry preview">
                <h3>Finish the exercise first</h3>
                <p>
                  This passage is hidden during practice. Finish the exercise or reveal its sources
                  before reviewing the comments.
                </p>
              </section>
              <div className="versions-actions">
                <button className="btn primary" onClick={resume}>
                  Resume exercise
                </button>
              </div>
            </div>
          ) : (
            <div className="versions-preview">
              <section ref={text} key={item.id} tabIndex={0} aria-label="Deleted entry preview">
                <strong>{location}</strong>
                {note.source?.quote && <blockquote>{note.source.quote}</blockquote>}
                {note.body && <p className="versions-body">{note.body}</p>}
                {existing && (
                  <div className="versions-links">
                    <strong>Current entry at this passage</strong>
                    <p className="versions-body">{existing.body || 'No comment'}</p>
                    <p className="muted">
                      {editing
                        ? 'Finish the current edit first.'
                        : note.body?.trim()
                          ? 'You can add the old comment below the current one. The current highlight and all its links stay in place.'
                          : 'Keep the current entry. You can clear this older copy separately.'}
                    </p>
                  </div>
                )}
                {!book && (
                  <p className="versions-links">
                    This book is no longer in the library. You can still copy the saved text.
                  </p>
                )}
              </section>
              <div className="versions-actions">
                <button className="btn" onClick={copy}>
                  <Copy size={15} /> Copy text
                </button>
                {book && (!existing || note.body?.trim()) && (
                  <button className="btn primary" disabled={busy || editing} onClick={recover}>
                    <RotateCcw size={15} />
                    {existing ? 'Append old comment' : 'Restore entry'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="versions-empty muted" role="status">
          {query ? 'No matching entries.' : 'No deleted reference entries.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer className="between muted">
        <span aria-live="polite">
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
        </span>
        {item && (!exercise || selected.length > 0) && (
          <button
            className="inline-action"
            disabled={busy}
            onClick={() => confirm(selected.length ? selected : [item])}
          >
            <Trash2 size={15} />
            {selected.length ? 'Clear selected (' + selected.length + ')' : 'Clear this entry'}
          </button>
        )}
      </footer>
    </div>
  )
}
