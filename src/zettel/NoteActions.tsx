import { useMemo, useState } from 'react'
import { ArrowDown, BookOpen, GitFork, Layers, Link2, PanelsTopLeft } from 'lucide-react'
import { useWorkspace } from '../context'
import { afterSave } from '../drafts'
import { indexNotes } from '../links'
import { NoteSelect } from '../NoteSelect'
import type { Note } from '../types'
import { modifierKey } from '../utils'
import { deleteNote } from '../versions'
import { useSafeChange } from './DeletionReview'
import { noteLabel, roleNames, roleOf } from './roles'
import { linkPair, linkStatus, removalImpact } from './retirement'
import './noteActions.css'

function Preview({ note }: { note: Note }) {
  const { data } = useWorkspace()
  const book = note.source && data.books.find((b) => b.id === note.source?.bookId)
  const reference = note.role === 'reference'
  const text = note.body || (!reference && note.source?.quote)
  return (
    <div className="pair-preview">
      <strong>{noteLabel(note, data.books) || 'Untitled note'}</strong>
      {text && <p>{text.slice(0, 350)}</p>}
      {book && (!reference || !!note.source?.quote.trim()) && (
        <small className="row">
          <BookOpen size={14} />
          <span className="truncate">{book.title}</span>
          {book.format === 'pdf' ? 'p.' : '§'} {note.source!.page}
        </small>
      )}
    </div>
  )
}

function Remove({ note }: { note: Note }) {
  const { data, show, go, toast } = useWorkspace()
  const { save, busy, error } = useSafeChange()
  const children = data.notes.filter((n) => n.predecessor === note.id)
  const [detach, allowDetach] = useState(false)
  const label = roleNames[roleOf(note)].toLowerCase()
  const impact = useMemo(() => removalImpact(data, note), [data, note])
  const otherBoards = impact.boards - impact.maps
  const boardSummary = [
    impact.maps && impact.maps + (impact.maps === 1 ? ' map' : ' maps'),
    otherBoards &&
      otherBoards +
        (impact.maps ? ' other' : '') +
        (otherBoards === 1 ? ' Studio board' : ' Studio boards'),
  ]
    .filter(Boolean)
    .join(' and ')
  const { id } = note
  function confirm() {
    if (children.length && !detach) return
    void save(deleteNote(data, id, detach), () => {
      show(null)
      go('notes', note.role === 'fleeting' ? 'kind:fleeting' : 'kind:main')
      toast(roleNames[roleOf(note)] + ' deleted')
    })
  }
  return (
    <div className="stack manage-note">
      <h2>Delete this {label}?</h2>
      <section className="stack impact-review" aria-label="Deletion impact" tabIndex={0}>
        <strong className="retire-title">{noteLabel(note, data.books) || 'Untitled note'}</strong>
        {(impact.check || impact.flow || impact.second) && (
          <div className="impact-warning">
            {impact.flow && <p>This ends the open Flow session and removes its response.</p>}
            {impact.second && <p>Flow will keep your writing without its link to this note.</p>}
            {impact.check && (
              <p>This closes your one-day check. Only scores you have already saved will remain.</p>
            )}
          </div>
        )}
        {!!(impact.related || impact.cards || impact.boards) && (
          <ul className="impact-list">
            {!!impact.related && (
              <li>
                <GitFork size={17} />
                <div>
                  <strong>
                    {impact.related} connected {impact.related === 1 ? 'note' : 'notes'}
                  </strong>
                  <p>Direct links{impact.captions ? ' and their explanations' : ''} will be removed.</p>
                  {!!impact.titles && (
                    <p>
                      {impact.titles === 1 ? 'One note links' : impact.titles + ' notes link'} by title.{' '}
                      {impact.redirects
                        ? 'Those links will immediately point to another note with the same title.'
                        : 'Reusing this title will redirect those links.'}
                    </p>
                  )}
                </div>
              </li>
            )}
            {!!impact.cards && (
              <li>
                <Layers size={17} />
                <div>
                  <strong>
                    {impact.cards} linked {impact.cards === 1 ? 'flashcard' : 'flashcards'}
                  </strong>
                  <p>Answers and schedules stay intact.</p>
                </div>
              </li>
            )}
            {!!impact.boards && (
              <li>
                <PanelsTopLeft size={17} />
                <div>
                  <strong>{boardSummary}</strong>
                  {!!impact.maps && (
                    <p>
                      Each “Missing note” step keeps its reason. Restore the original to reconnect it.
                    </p>
                  )}
                  <p>Studio drafts stay. Check citations.</p>
                </div>
              </li>
            )}
          </ul>
        )}
        {children.length > 0 && (
          <div className="impact-branches stack">
            <strong>Branches that start here</strong>
            <ul>
              {children.map((n) => (
                <li key={n.id}>{n.title}</li>
              ))}
            </ul>
            <label>
              <input type="checkbox" checked={detach} onChange={(e) => allowDetach(e.target.checked)} />
              Keep these branches as separate trains. Their IDs stay the same.
            </label>
          </div>
        )}
        <p className="muted">
          Recover recent deletions in Settings → Note history. Backups include this history.
        </p>
        {data.notes.length > 1 && (
          <button className="inline-action" onClick={() => show({ kind: 'linkNote', id })}>
            <Link2 size={16} /> Keep both and link to another note
          </button>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="btn" data-initial-focus onClick={() => show(null)}>
          Cancel
        </button>
        <button
          className="btn danger"
          disabled={busy || (!!children.length && !detach)}
          onClick={confirm}
        >
          Delete {label}
        </button>
      </div>
    </div>
  )
}

function Link({ note }: { note: Note }) {
  const { data, store, write, toast, show } = useWorkspace()
  const [selection, choose] = useState('')
  const others = useMemo(() => data.notes.filter((n) => n.id !== note.id), [data.notes, note])
  const destination = indexNotes(data.notes).byId.get(selection)
  const state = useMemo(
    () => linkStatus(data.notes, note.id, selection),
    [data.notes, note.id, selection],
  )
  function connect() {
    if (state !== 'available' || !destination) return
    show(null)
    if (store.snapshot().data !== data) return toast('The library changed. Check the two notes again.')
    write((d) => linkPair(d, note.id, destination.id))
    afterSave(
      store,
      () => {
        if (indexNotes(store.committed().notes).byId.get(note.id)?.links.includes(destination.id))
          toast('Notes linked')
      },
      true,
    )
  }
  return (
    <div
      className="stack manage-note"
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' &&
          (event.ctrlKey || event.metaKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault()
          if (!event.repeat) connect()
        }
      }}
    >
      <h2>Link two notes</h2>
      <p>Keep each idea with its own sources and flashcards. Add one link and a backlink.</p>
      <Preview note={note} />
      <div className="pair-picker">
        <span className="row">
          <ArrowDown size={16} /> Link to
        </span>
        <NoteSelect
          items={others}
          value={destination}
          label="Link to"
          choose={choose}
          optional
          emptyLabel="Choose a note…"
          initialFocus
          clearOnSearch
        />
      </div>
      <div role="status">
        {destination && <Preview note={destination} />}
        {state === 'connected' && <p>These notes are already connected.</p>}
        {state === 'ambiguous' && <p>Give each note a unique title before linking.</p>}
      </div>
      <div className="modal-actions">
        <button className="btn" onClick={() => show(null)}>
          Cancel
        </button>
        {state === 'connected' ? (
          <button
            className="btn primary"
            onClick={() => show({ kind: 'describe', from: note.id, to: selection })}
          >
            Describe link
          </button>
        ) : (
          <button className="btn primary" disabled={state !== 'available'} onClick={connect}>
            Add link <kbd>{modifierKey} ↵</kbd>
          </button>
        )}
      </div>
    </div>
  )
}

export function NoteActions({ id, remove }: { id: string; remove: boolean }) {
  const { data } = useWorkspace()
  const [reviewed] = useState(data)
  const note = indexNotes(data.notes).byId.get(id)
  if (!note || data !== reviewed)
    return <p role="alert">The library changed. Close this window and check the note again.</p>
  return remove ? <Remove note={note} /> : <Link note={note} />
}
