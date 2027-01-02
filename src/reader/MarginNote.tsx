import { useId, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, ChevronUp, Layers, MapPin, Split, X } from 'lucide-react'
import { noteCard, useWorkspace } from '../context'
import { PassageCoach } from '../assistant/Coach'
import { develop } from '../zettel/roles'
import { entryForSource, entryName } from '../zettel/references'
import { MarkEditor, MarkSample } from '../zettel/MarkEditor'
import { entryMark, renderEntryMark, type EntryMark } from '../zettel/entryMark'
import { TopicInput } from '../zettel/TopicInput'
import { afterSave, discard, drafts, finishDraft, hold, isDraftHeld, transientOnly } from '../drafts'
import { passageKey, passagePlace, samePassage } from '../passages'
import { saveNote } from '../versions'
import type { Book, Highlight, Note, Source } from '../types'
import { modifierKey, uid } from '../utils'
import './margin.css'

type Props = {
  book: Book
  page: number
  pageSource: () => Source
  visit: (page: number, source?: Source) => void
  request?: { source?: Source }
  onHandled: () => void
  onSaved: (id: string) => void
  previewMark: (mark?: Highlight) => void
}

function MarginQuote({ quote, mark }: { quote: string; mark?: EntryMark }) {
  const id = useId()
  const text = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const count = useMemo(() => {
    let characters = 0
    for (const _ of quote) characters++
    return characters.toLocaleString()
  }, [quote])

  useLayoutEffect(() => {
    const box = text.current
    if (!box || expanded) return
    box.scrollTop = 0
    const measure = () => setClipped(box.scrollHeight > box.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [expanded])

  return (
    <div className="reader-margin-excerpt">
      {clipped && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {expanded ? 'Collapse quote' : 'Show full quote'}
          <small>{count} chars</small>
        </button>
      )}
      <span
        ref={text}
        id={id}
        role={expanded ? 'region' : undefined}
        aria-label={expanded ? 'Quoted passage' : undefined}
        tabIndex={expanded ? 0 : undefined}
        onKeyDown={(event) => {
          // Let Space scroll the focused quotation.
          if (event.key === ' ') event.stopPropagation()
        }}
      >
        <MarkSample quote={quote} mark={mark} />
      </span>
    </div>
  )
}

export function MarginNote({
  book,
  page,
  pageSource,
  visit,
  request,
  onHandled,
  onSaved,
  previewMark,
}: Props) {
  const { active, data, show, store, write, toast, card } = useWorkspace()
  const key = 'margin-' + book.id
  // The full editor and New → Resume update this same draft. Read the latest
  // copy when returning to the reader, including tags and explicit links.
  const [, refresh] = useReducer((value) => value + 1, 0)
  const held = drafts().find((item) => item.key === key)
  // Opening a saved entry is read-only until the reader makes an edit.
  // In particular it shouldn't register a draft that blocks removal.
  const [selected, select] = useState<{ id: string; submitting?: boolean }>()
  const selectedEntry = selected && data.notes.find((entry) => entry.id === selected.id)
  const draft = held?.kind === 'note' ? held.draft : selectedEntry || {}
  const { body = '', tags = [], source = { bookId: book.id, page, quote: '' } } = draft
  const edit = held?.kind === 'note' ? held.mark : undefined
  const mark = entryMark(data, source, edit)
  // Session drafts are deserialized on each read. Only a change to the
  // passage or its appearance should redraw the preview on the page.
  const previewKey = edit && mark && (mark.saved?.id ?? passageKey(source))
  useLayoutEffect(() => {
    if (!active || !previewKey || !mark) return
    previewMark(renderEntryMark(mark))
    return () => previewMark()
  }, [active, previewKey, mark?.saved, edit?.color, edit?.style, edit?.hidden, previewMark])
  const original = draft.id ? data.notes.find((note) => note.id === draft.id) : undefined
  const label = passagePlace(source, book.format)
  const input = useRef<HTMLTextAreaElement>(null)
  const pending = useRef<Note | null>(null)
  // Creating the highlight, scrolling or bookmarking can all be saving when
  // the reader starts typing. Only lock an edit this editor just submitted.
  const writing = !!selected?.submitting && store.snapshot().status === 'saving'
  const question = draft.question?.trim() || undefined
  const empty = !body.trim() && !tags.some(Boolean) && !question
  const canSave = !!held && (!empty || !!source.quote || !!original)

  // A later edit, page, dialog or new M request supersedes the pending
  // focus change, even if two submissions commit together.
  useLayoutEffect(() => {
    pending.current = null
  }, [active, page, request])

  function change(fields: Partial<Note>, appearance = edit) {
    pending.current = null
    // Read the viewport on the first edit, before the debounced library position
    // necessarily catches up. Later edits stay attached to the original place.
    const next = {
      role: 'reference' as const,
      ...draft,
      source: draft.source ?? pageSource(),
      ...fields,
    }
    if (
      !next.id &&
      !next.title &&
      !next.body &&
      !next.question?.trim() &&
      !next.source.quote &&
      !next.links?.length &&
      !next.tags?.some(Boolean)
    )
      discard(key)
    else hold({ key, kind: 'note', draft: next, mark: fields.source ? undefined : appearance }, original)
    refresh()
  }

  useLayoutEffect(() => {
    if (!request) {
      // The quote and its controls mount above the focused field when the
      // request clears. Reveal them too, even after editing far down the list.
      const field = input.current
      const panel = field?.closest('.reader-panel')
      if (field && panel && document.activeElement === field) {
        panel.scrollTop = 0
        // The quote measures its text and may insert "Show full quote" in a
        // second render. Wait for that layout before revealing the field.
        const frame = requestAnimationFrame(() => {
          if (
            document.activeElement === field &&
            field.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom - 12
          )
            field.scrollIntoView({ block: 'end' })
        })
        return () => cancelAnimationFrame(frame)
      }
      return
    }
    if (request.source) {
      const entry = entryForSource(data, request.source)
      const editing =
        entry && drafts().find((d) => d.kind === 'note' && d.draft.id === entry.id && d.key !== key)
      if (entry && editing) {
        onHandled()
        show({ kind: 'note', resume: editing.key, draft: entry })
        return
      }
      // A writer can add evidence to a note on the same page. Never silently
      // move an existing idea to a different page or replace its citation.
      const blank = !held || (!draft.id && !edit && empty && !draft.title && !draft.links?.length)
      if (blank) {
        if (held) discard(key)
        select(entry ? { id: entry.id } : undefined)
        if (!entry) hold({ key, kind: 'note', draft: { role: 'reference', source: request.source } })
        refresh()
      } else if (!entry && !draft.id && !source.quote && request.source.page === source.page)
        change({ source: request.source })
      else if (!samePassage(request.source, source))
        toast('Resuming your draft at ' + label + '. Save it before adding a new passage.')
    } else if (!held) select(undefined)
    input.current?.focus({ preventScroll: true })
    onHandled()
  }, [request])

  function followUp(saved: Note, next?: 'card' | 'main') {
    if (next === 'card') card({ ...noteCard(saved), deck: saved.tags[0] || book.title })
    else if (next === 'main') show(develop(saved))
  }

  function save(next?: 'card' | 'main') {
    if (writing) return
    if (!held && original) return followUp(original, next)
    if (!canSave) return
    const focus = document.activeElement
    const old =
      original ??
      (!draft.id && (source.quote || source.entryId) ? entryForSource(data, source) : undefined)
    if (!old && (draft.id || source.entryId || source.highlightId)) {
      toast('This entry is no longer available. Your draft is still here.')
      return
    }
    const now = Date.now()
    const note: Note = {
      ...old,
      role: draft.role ?? 'reference',
      id: old?.id ?? uid(),
      title: old?.title ?? entryName(data, source),
      body: body.trim(),
      question,
      source: old?.source ?? source,
      tags,
      links: (draft.links || []).filter((id) => data.notes.some((n) => n.id === id)),
      created: old?.created ?? now,
      updated: now,
    }
    pending.current = note
    const submission = selected && { id: note.id, submitting: true }
    select(submission)
    // If the write fails, a retry updates the in-memory note without duplicating it.
    hold({ key, kind: 'note', draft: { ...draft, id: note.id, source: note.source }, mark: edit }, old)
    write((d) => saveNote(d, old, note, edit))
    finishDraft(store, key, () => {
      refresh()
      // Don't close another entry opened while this write was pending.
      select((current) => (current === submission ? undefined : current))
      toast('Comment saved · ' + label, { kind: 'note', id: note.id })
    })
    // Only the first attempt may move focus or open a follow-up. A retry
    // still confirms the saved note without interrupting another draft.
    afterSave(store, () => {
      if (pending.current !== note) return
      pending.current = null
      if (!input.current || isDraftHeld(key) || document.querySelector('dialog[open]')) return
      // A disabled or removed submit button can drop focus to the document.
      const lostButton =
        focus instanceof HTMLButtonElement &&
        (!focus.isConnected || focus.disabled) &&
        document.activeElement === document.body
      if (document.activeElement !== focus && !lostButton) return
      const saved = store.snapshot().data.notes.find((n) => n.id === note.id)
      if (!saved) return
      // Native dialogs restore this target on close. G O must also work
      // immediately after saving a card or a developed main note.
      onSaved(saved.id)
      followUp(saved, next)
    })
  }

  const location = (
    <>
      <MapPin size={14} />
      {label}
    </>
  )
  return (
    <>
      <form
        aria-label="Margin comment"
        className="reader-margin"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'enter') {
            e.preventDefault()
            if (!e.repeat) save('card')
            return
          }
          if (e.key !== 'Enter') return
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            if (!e.repeat) save()
          } else if (e.target instanceof HTMLInputElement) {
            e.preventDefault()
            input.current?.focus()
          }
        }}
      >
        <div className="reader-margin-header">
          {held || original || source.quote || page !== source.page ? (
            <button type="button" title={'Go to ' + label} onClick={() => visit(source.page, source)}>
              {location}
            </button>
          ) : (
            <span>{location}</span>
          )}
          {original && !writing && (
            <button
              type="button"
              onClick={() => {
                if (held) discard(key)
                select(undefined)
                refresh()
                input.current?.focus()
              }}
            >
              {held ? 'Discard edits' : 'Done'}
            </button>
          )}
          {held || writing ? (
            <small role={writing ? 'status' : undefined}>
              {writing ? 'Saving…' : transientOnly() ? 'Draft · until reload' : 'Draft · this tab'}
            </small>
          ) : (
            !original && <kbd title="Add comment">m</kbd>
          )}
        </div>
        {source.quote && (
          <div className="reader-margin-quote">
            <MarginQuote key={source.quote} quote={source.quote} mark={mark} />
            {!draft.id && !source.entryId && !source.highlightId && (
              <button
                type="button"
                disabled={writing}
                aria-label="Remove quoted passage"
                title="Remove quoted passage"
                onClick={() =>
                  change({
                    source:
                      source.page === page
                        ? pageSource()
                        : { bookId: book.id, page: source.page, quote: '' },
                  })
                }
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
        {mark && <MarkEditor mark={mark} disabled={writing} onChange={(next) => change({}, next)} />}
        <textarea
          ref={input}
          rows={4}
          value={body}
          readOnly={writing}
          aria-label="Margin comment"
          aria-keyshortcuts="M"
          placeholder="Add a comment. What stands out?"
          onChange={(e) => change({ body: e.target.value })}
        />
        <TopicInput tags={tags} readOnly={writing} onChange={(tags) => change({ tags })} />
        <div className="reader-margin-tools">
          <button
            type="button"
            disabled={writing}
            title="Open the reference entry editor"
            onClick={() =>
              show({
                kind: 'note',
                resume: key,
                draft: { role: 'reference', ...draft, source: draft.source ?? pageSource() },
              })
            }
          >
            Full editor <ArrowUpRight size={15} />
          </button>
          <button
            type="submit"
            className="btn"
            disabled={!canSave || writing}
            title={'Save comment (' + modifierKey + '+Enter)'}
            aria-label="Save comment"
            aria-keyshortcuts="Control+Enter Meta+Enter"
          >
            Save comment
          </button>
        </div>
        {(canSave || (!held && original)) && (
          <div className="reader-margin-next">
            {held && <span>Save and</span>}
            <button
              type="button"
              disabled={writing}
              title={'Create flashcard (' + modifierKey + '+Shift+Enter)'}
              aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
              onClick={() => save('card')}
            >
              <Layers size={14} />
              Create flashcard
            </button>
            <button
              type="button"
              disabled={writing}
              title="Create a linked main note"
              onClick={() => save('main')}
            >
              <Split size={14} />
              Create main note
            </button>
          </div>
        )}
      </form>
      {source.quote && (
        <PassageCoach
          key={source.entryId ?? source.highlightId ?? [source.page, source.start, source.end].join('/')}
          quote={source.quote}
          comment={body}
        />
      )}
    </>
  )
}
