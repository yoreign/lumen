import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronRight, Eye, EyeOff, Link2, Trash2 } from 'lucide-react'
import { useWorkspace } from '../context'
import { detachChangedEdits, draftCount, drafts, watchDraftCount } from '../drafts'
import { NoteSelect } from '../NoteSelect'
import { fromHighlight } from '../passages'
import { canUseWikiLink, indexNotes, normalize, wiki } from '../links'
import type { Library, Note } from '../types'
import { deleteEntry, hiddenEntries, entryUses, resolveUse, type Use } from './deletion'
import {
  entryForSource,
  marker,
  sameCitation,
  ownedMark,
  saveHighlight,
  setMarkVisible,
  sharedMark,
  sourcesOf,
} from './references'
import { noteLabel, roleNames, roleOf } from './roles'
import { topicLine } from './topics'
import './deletion.css'

// Use the same durable, revision-checked operation as imports. No optimistic
// deletion while another tab may have added a citation or storage may be full.
export function useSafeChange() {
  const { data, store } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(next: Library, done: () => void) {
    if (busy || next === data) return
    setBusy(true)
    setError('')
    const result = await store.restore(data, next, {})
    setBusy(false)
    if (result === 'saved') done()
    else
      setError(
        result === 'changed'
          ? 'The library changed. Close this window and refresh Lumen to check the latest links. Nothing was removed.'
          : 'Could not save. Check storage before trying again. Your original work is intact.',
      )
  }
  return { save, busy: busy || store.snapshot().status !== 'saved', error }
}

function names(note: Note, data: Library) {
  const book = data.books.find((b) => b.id === note.source?.bookId)
  return (
    (book?.title ?? 'Book unavailable') +
    (book?.format === 'epub' ? ' · § ' : ' · p. ') +
    note.source?.page
  )
}
function EntrySummary({ note, hidden }: { note: Note; hidden: boolean }) {
  const { data } = useWorkspace()
  const quote = note.source?.quote.trim()
  return (
    <span>
      <small>{names(note, data)}</small>
      {hidden ? (
        <strong>Active exercise</strong>
      ) : (
        <>
          <strong dir="auto">
            {quote ? noteLabel(note, data.books) : note.body.trim() || 'No comment'}
          </strong>
          {quote && note.body.trim() && <span dir="auto">{note.body}</span>}
          {!!note.tags.length && <small>{topicLine(note.tags)}</small>}
        </>
      )}
    </span>
  )
}
function Preview({ note }: { note: Note }) {
  const { data } = useWorkspace()
  return (
    <section className="delete-source">
      <strong>{names(note, data)}</strong>
      {note.source?.quote && <blockquote>{note.source.quote}</blockquote>}
      {note.body && <p>{note.body}</p>}
    </section>
  )
}

function typeLabel(use: Use, data: Library) {
  if (use.kind === 'card') return 'Flashcard'
  if (use.kind === 'board') return 'Studio'
  if (use.kind !== 'note' || use.hidden) return 'Exercise'
  const n = data.notes.find((x) => x.id === use.id)
  return n ? roleNames[roleOf(n)] : 'Note'
}

// Drafts are private to this tab. Include a draft only when the editor
// would resume with this entry, never on a title or quotation match alone.
function pendingDrafts(data: Library, entry: Note) {
  const { byName, byId } = indexNotes(data.notes)
  return drafts().flatMap((item) => {
    const reasons = []
    if (item.kind === 'card') {
      if (item.draft.noteId === entry.id) reasons.push('Originating note')
      if (entryForSource(data, item.draft.source)?.id === entry.id) reasons.push('Flashcard source')
    } else if (item.draft.id === entry.id) reasons.push('Unfinished edit')
    else {
      const note = item.draft
      const current = note.id && byId.get(note.id)
      if (
        note.links?.includes(entry.id) &&
        (!current || !item.baseLinks?.includes(entry.id) || current.links.includes(entry.id))
      )
        reasons.push('Direct link')
      sourcesOf(note).forEach((s, i) => {
        if (entryForSource(data, s)?.id === entry.id) reasons.push('Source ' + (i + 1))
      })
      // A paused exercise is plain writing until the learner makes a note.
      if (!item.recall && !item.bridge)
        for (const [, name] of (note.body ?? '').matchAll(wiki)) {
          if (byName.get(normalize(name))?.id === entry.id) {
            reasons.push('Written link')
            break
          }
        }
    }
    return reasons.length ? [{ item, reason: reasons.join(' · ') }] : []
  })
}

// Keep review in the reader's language. Only the marker under review is
// emphasized. Other numbered citations remain visible for context.
function CitationExcerpt({ text, index }: { text: string; index: number }) {
  return (
    <>
      {text.split(marker).map((piece, i) => {
        if (i % 2 === 0) return piece
        const number = (
          <>
            <span className="sr-only">Source </span>
            {piece}
          </>
        )
        return Number(piece) === index + 1 ? <mark key={i}>{number}</mark> : <sup key={i}>{number}</sup>
      })}
    </>
  )
}

function Usage({
  entry,
  library,
  use,
  back,
  open,
}: {
  entry: Note
  library: Library
  use: Use
  back: () => void
  open: () => void
}) {
  const { data, toast } = useWorkspace()
  const { busy, error, save } = useSafeChange()
  const [selected, select] = useState(0)
  const [replacementId, choose] = useState('')
  const part = use.parts[selected] ?? use.parts[0]
  const note = data.notes.find((n) => n.id === use.id && use.kind === 'note')
  const flash = data.cards.find((c) => c.id === use.id && use.kind === 'card')
  const hidden = hiddenEntries(data)
  const options = data.notes.filter(
    (n) =>
      !hidden.has(n.id) &&
      n.role === 'reference' &&
      n.source &&
      n.id !== entry.id &&
      n.id !== note?.id &&
      (part.kind !== 'mention' || canUseWikiLink(n.title, data.notes)),
  )
  const canReplace =
    ['link', 'origin', 'mention', 'citation', 'pin'].includes(part.kind) && options.length > 0
  const replacement = (canReplace && options.find((n) => n.id === replacementId)) || undefined
  const merging =
    replacement?.source &&
    part.kind === 'citation' &&
    note &&
    sourcesOf(note).some((s, i) => i !== part.index && sameCitation(s, replacement.source!))
  const contexts = [...new Set(part.context?.filter(Boolean))]
  const pending = drafts().some(
    (d) =>
      (d.kind === use.kind && d.draft.id === use.id) || (d.kind === 'note' && d.draft.id === entry.id),
  )
  const explanation =
    part.kind === 'mention'
      ? 'The words stay as plain text.'
      : part.kind === 'outgoingMention'
        ? 'The linked words in this comment stay as plain text. Direct links stay intact.'
        : part.kind === 'outgoing'
          ? 'Only the direct link from this entry is removed. The comment stays intact.'
          : part.kind === 'pin'
            ? 'The pin is removed. A written memo stays as an idea.'
            : part.kind === 'citation' && note
              ? 'The quoted source and its inline markers are removed. Other sources are renumbered. Your words stay.'
              : flash
                ? 'Both sides and the review schedule stay intact.'
                : 'The link is removed. Your writing stays intact.'
  return (
    <>
      <button className="inline-action" onClick={back}>
        <ArrowLeft size={15} /> Back to review
      </button>
      <h2>{use.title}</h2>
      <div className="between wrap">
        <strong>{typeLabel(use, data)}</strong>
        <button className="inline-action" onClick={open}>
          Open {typeLabel(use, data).toLowerCase()} <ArrowUpRight size={15} />
        </button>
      </div>
      {flash && (
        <details>
          <summary>Show flashcard answer</summary>
          <p className="delete-context">{flash.back}</p>
        </details>
      )}
      {use.parts.length > 1 && (
        <label className="stack">
          Choose the link to review
          <select
            value={selected}
            onChange={(e) => {
              select(Number(e.target.value))
              choose('')
            }}
          >
            {use.parts.map((p, i) => (
              <option key={i} value={i}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <strong>{part.label}</strong>
      {note?.body && !contexts.length && (
        <p className="delete-context" tabIndex={0}>
          <CitationExcerpt text={note.body} index={-1} />
        </p>
      )}
      {contexts.map((text, i) => (
        <p className="delete-excerpt" key={i}>
          {part.kind === 'citation' && part.index !== undefined ? (
            <CitationExcerpt text={text} index={part.index} />
          ) : (
            text
          )}
        </p>
      ))}
      <Preview note={entry} />
      {canReplace && (
        <label className="stack">
          Replace with another reference entry
          <NoteSelect
            label="Replacement reference entry"
            optional
            emptyLabel="Unlink without replacing"
            items={options}
            value={replacement}
            choose={choose}
          />
        </label>
      )}
      {replacement && <Preview note={replacement} />}
      <p className="muted">
        {merging
          ? 'This entry is already cited. The two citations will share one source and any later sources will be renumbered.'
          : replacement
            ? 'Only this link will point to the selected entry. Other links stay as they are.'
            : explanation}
      </p>
      {pending && (
        <p role="alert">Finish or discard the unfinished edit in New before changing this link.</p>
      )}
      {error && (
        <p role="alert" className="danger-text">
          {error}
        </p>
      )}
      <div className="modal-actions wrap">
        <button className="btn" onClick={back}>
          Cancel
        </button>
        <button
          className="btn primary"
          disabled={busy || pending}
          onClick={() => {
            void save(resolveUse(library, entry, use, part, replacement), () => {
              back()
              toast(replacement ? 'Link replaced' : 'Link removed')
            })
          }}
        >
          {replacement ? 'Replace link' : 'Unlink'}
        </button>
      </div>
    </>
  )
}

export function EntryReview({
  id,
  markId,
  backToBook,
}: {
  id?: string
  markId?: string
  backToBook?: () => void
}) {
  const { data, show, go, toast, openNote, card, rememberReview, page, id: current } = useWorkspace()
  const { busy, error, save } = useSafeChange()
  const [selected, select] = useState<Use>()
  useSyncExternalStore(watchDraftCount, draftCount)
  const heading = useRef<HTMLDivElement>(null)
  const { entry, library } = useMemo(() => {
    const mark = markId ? data.highlights.find((h) => h.id === markId) : undefined
    if (!mark) return { entry: data.notes.find((n) => n.id === id), library: data }
    const source = fromHighlight(mark)
    const library = entryForSource(data, source) ? data : saveHighlight(data, mark)
    return { entry: entryForSource(library, source), library }
  }, [data, markId, id])
  const uses = useMemo(() => (entry ? entryUses(library, entry) : []), [entry, library])
  const active = uses.find((u) => u.id === selected?.id && u.kind === selected?.kind)
  useLayoutEffect(() => {
    if (heading.current) {
      heading.current.closest('dialog')?.scrollTo(0, 0)
      heading.current.focus({ preventScroll: true })
    }
  }, [active])
  if (markId && sharedMark(data, markId)) {
    const hidden = hiddenEntries(data)
    return (
      <div className="stack entry-review">
        <h2>Several comments share this highlight</h2>
        <p>Choose a reference entry to review. The highlight stays until the last entry is deleted.</p>
        <div className="uses-list">
          {data.notes
            .filter((n) => n.role === 'reference' && n.source?.highlightId === markId)
            .map((n) => (
              <button key={n.id} onClick={() => show({ kind: 'removeNote', id: n.id })}>
                <EntrySummary note={n} hidden={hidden.has(n.id)} />
                <ChevronRight size={16} />
              </button>
            ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => show(null)}>
            Cancel
          </button>
        </div>
      </div>
    )
  }
  if (!entry?.source) return <p role="status">This entry is no longer available.</p>
  const mark = ownedMark(library, entry)
  const shared = !!entry.source.highlightId && sharedMark(library, entry.source.highlightId)
  const pending = pendingDrafts(library, entry)
  const count = uses.length + pending.length
  const hidden = uses.filter((u) => u.hidden && u.kind !== 'note')
  function done() {
    if (backToBook) backToBook()
    else show(null)
  }
  function remember() {
    rememberReview(markId ? { kind: 'removeMark', id: markId } : { kind: 'removeNote', id: entry!.id })
  }
  function open(u: Use) {
    remember()
    if (u.hidden && (u.kind === 'forecast' || data.forecast?.active?.noteId === u.id))
      show({ kind: 'forecast' })
    else if (u.kind === 'board') go('studio', u.id)
    else if (u.kind === 'card') card(data.cards.find((c) => c.id === u.id))
    else if (u.kind === 'flow' || u.hidden) go('flow')
    else openNote(u.id)
  }
  if (hidden.length)
    return (
      <div ref={heading} className="stack entry-review" tabIndex={-1}>
        <h2>Finish the exercise first</h2>
        <p>
          This entry is in use. Finish or end the exercise to review its links without revealing an
          answer early.
        </p>
        <div className="uses-list">
          {hidden.map((u) => (
            <button key={u.kind + u.id} onClick={() => open(u)}>
              <span>
                <small>{u.title}</small>
                <strong>Resume exercise</strong>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={done}>
            {backToBook ? 'Back to book' : 'Cancel'}
          </button>
        </div>
      </div>
    )
  return (
    <div ref={heading} className="stack entry-review" tabIndex={-1}>
      {active ? (
        <Usage
          entry={entry}
          library={library}
          use={active}
          back={() => select(undefined)}
          open={() => open(active)}
        />
      ) : (
        <>
          <h2>Review before deleting</h2>
          <Preview note={entry} />
          {mark && (
            <button
              className="inline-action"
              disabled={busy}
              onClick={() => {
                void save(setMarkVisible(library, entry.id, !!mark.hidden), () => {
                  done()
                  toast(
                    mark.hidden ? 'Highlight visible again' : 'Highlight hidden · Reference entry kept',
                  )
                })
              }}
            >
              {mark.hidden ? <Eye size={16} /> : <EyeOff size={16} />}
              {mark.hidden ? 'Show highlight color' : 'Hide highlight color'}
            </button>
          )}
          {mark && (
            <p className="muted">Changing the color visibility keeps this entry and all its links.</p>
          )}
          <strong role="status">
            {count} {count === 1 ? 'item still uses' : 'items still use'} this entry
          </strong>
          {!!uses.length && <p>Review each item and unlink it or choose a different source first.</p>}
          {!!uses.length && (
            <div className="uses-list">
              {uses.map((use) => (
                <button key={use.kind + use.id} onClick={() => (use.hidden ? open(use) : select(use))}>
                  <span>
                    <small>{typeLabel(use, data)}</small>
                    <strong>{use.title}</strong>
                    <span>
                      {use.hidden ? 'Resume exercise' : use.parts.map((p) => p.label).join(' · ')}
                    </span>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
          {!!pending.length && (
            <>
              <p role="alert">
                Finish or discard your {pending.length === 1 ? 'draft' : 'drafts'}, or unlink the entry.
                In the editor, Cancel discards a draft and Close keeps it.
              </p>
              <div className="uses-list">
                {pending.map(({ item, reason }) => {
                  const board =
                    item.kind === 'note' &&
                    data.boards?.find((b) => b.id === (item.bridge?.boardId ?? item.mapId) && b.hidden)
                  const kind = item.kind === 'card' ? 'Flashcard' : roleNames[roleOf(item.draft)]
                  const title = item.kind === 'card' ? item.draft.front : item.draft.title
                  return (
                    <button
                      key={item.key}
                      onClick={() => {
                        if (detachChangedEdits(data) && !drafts().some((d) => d.key === item.key))
                          return toast(
                            'The saved item changed. Your writing is a separate draft under New.',
                          )
                        remember()
                        if (board) go('studio', board.id)
                        else show({ ...item, resume: item.key })
                      }}
                    >
                      <span>
                        <small>
                          {kind} draft{!board && ' · ' + reason}
                        </small>
                        {!board && title && <strong className="truncate">{title}</strong>}
                        <span>{board ? 'Resume exercise' : 'Review draft'}</span>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  )
                })}
              </div>
            </>
          )}
          <p className="muted">
            {shared
              ? 'The shared highlight and other comments stay in place.'
              : mark
                ? 'Deletion removes the entry, comment and highlight.'
                : 'Deletion removes this entry and its comment.'}{' '}
            A recovery copy stays in Note history until you clear it.
          </p>
          {error && (
            <p role="alert" className="danger-text">
              {error}
            </p>
          )}
          <div className="sticky-actions">
            <div className="modal-actions wrap">
              <button className="btn" onClick={done}>
                {backToBook ? 'Back to book' : 'Cancel'}
              </button>
              <button
                className="btn danger"
                disabled={busy || count > 0}
                onClick={() => {
                  if (pendingDrafts(library, entry).length) return
                  void save(deleteEntry(library, entry), () => {
                    done()
                    if (!backToBook && page === 'notes' && current === entry.id)
                      go('notes', 'kind:reference')
                    toast('Reference entry deleted')
                  })
                }}
              >
                <Trash2 size={16} />{' '}
                {mark ? 'Delete reference entry and highlight' : 'Delete reference entry'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export function BookReview({ id }: { id: string }) {
  const { data, show, toast } = useWorkspace()
  const { save, busy, error } = useSafeChange()
  const [selected, choose] = useState<{ id?: string; markId?: string }>()
  const book = data.books.find((b) => b.id === id)
  const entries = data.notes.filter((n) => n.role === 'reference' && n.source?.bookId === id)
  const older = data.highlights.filter(
    (h) => h.bookId === id && !sharedMark(data, h.id) && !entryForSource(data, fromHighlight(h)),
  )
  const count = entries.length + older.length
  const hidden = useMemo(() => hiddenEntries(data), [data])
  if (selected) return <EntryReview {...selected} backToBook={() => choose(undefined)} />
  if (!book) return <p>Book unavailable.</p>
  return (
    <div className="stack entry-review">
      <h2>Remove “{book.title}”?</h2>
      {count > 0 ? (
        <>
          <p>
            {count} reference {count === 1 ? 'entry belongs' : 'entries belong'} to this book. Review and
            delete each entry before removing the book.
          </p>
          <div className="uses-list">
            {entries.map((n) => (
              <button key={n.id} onClick={() => choose({ id: n.id })}>
                <EntrySummary note={n} hidden={hidden.has(n.id)} />
                <Link2 size={16} />
              </button>
            ))}
            {older.map((h) => (
              <button key={h.id} onClick={() => choose({ markId: h.id })}>
                <span>{hidden.has('mark:' + h.id) ? 'Active exercise' : h.quote}</span>
                <Link2 size={16} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p>
          This removes the book, reading position and bookmarks. Notes and flashcards keep their quoted
          text, but you won’t be able to open this book from them. Earlier recovery copies remain in Note
          history.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="btn" data-initial-focus onClick={() => show(null)}>
          Cancel
        </button>
        <button
          className="btn danger"
          disabled={busy || count > 0}
          onClick={() => {
            void save({ ...data, books: data.books.filter((b) => b.id !== id) }, () => {
              show(null)
              toast('Book removed')
            })
          }}
        >
          Remove book
        </button>
      </div>
    </div>
  )
}
