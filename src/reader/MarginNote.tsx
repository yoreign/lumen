import { useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import { ArrowUpRight, MapPin, X } from 'lucide-react'
import { useWorkspace } from '../context'
import { discard, drafts, finishDraft, hold, transientOnly } from '../drafts'
import { normalize } from '../links'
import { saveNote } from '../versions'
import type { Book, Note, Source } from '../types'
import { modifierKey, uid } from '../utils'
import './margin.css'

type Props = {
  book: Book
  page: number
  pageSource: () => Source
  visit: (page: number, source?: Source) => void
  request?: { source?: Source }
  onHandled: () => void
}

export function MarginNote({ book, page, pageSource, visit, request, onHandled }: Props) {
  const { data, show, store, write, toast } = useWorkspace()
  const key = 'margin-' + book.id
  // The full editor and New → Resume update this same draft. Read the latest
  // copy when returning to the reader, including tags and explicit links.
  const [, refresh] = useReducer((value) => value + 1, 0)
  const held = drafts().find((item) => item.key === key)
  const draft = held?.kind === 'note' ? held.draft : {}
  const { title = '', body = '', source = { bookId: book.id, page, quote: '' } } = draft
  const label = (book.format === 'pdf' ? 'Page ' : 'Section ') + source.page
  const input = useRef<HTMLTextAreaElement>(null)
  const writing = !!draft.id && store.snapshot().status === 'saving'
  const question = draft.question?.trim() || undefined
  const empty = !title.trim() && !body.trim() && !question
  const names = useMemo(
    () =>
      new Set(data.notes.filter((note) => note.id !== draft.id).map((note) => normalize(note.title))),
    [data.notes, draft.id],
  )
  const error = /[\[\]]/.test(title)
    ? 'Remove square brackets from the title.'
    : title.trim() && names.has(normalize(title))
      ? 'Choose a unique title for this idea.'
      : ''

  function change(fields: Partial<Note>) {
    // Read the viewport on the first edit, before the debounced library position
    // necessarily catches up. Later edits stay attached to the original place.
    const next = { ...draft, source: draft.source ?? pageSource(), ...fields }
    if (
      !next.title &&
      !next.body &&
      !next.question?.trim() &&
      !next.source.quote &&
      !next.links?.length &&
      !next.tags?.some(Boolean)
    )
      discard(key)
    else hold({ key, kind: 'note', draft: next })
    refresh()
  }

  useLayoutEffect(() => {
    if (!request) return
    if (request.source) {
      // A writer can add evidence to a note on the same page. Never silently
      // move an existing idea to a different page or replace its citation.
      const blank = empty && !draft.links?.length && !draft.tags?.some(Boolean)
      if (blank || (!source.quote && request.source.page === source.page))
        change({ source: request.source })
      else if (request.source.page !== source.page || request.source.start !== source.start)
        toast('Resuming your draft at ' + label + '. Save it before adding a new passage.')
    }
    input.current?.focus()
    onHandled()
  }, [request])

  function save() {
    if (empty || writing || error) return
    const old = data.notes.find((note) => note.id === draft.id)
    // Leave wiki markup untouched in the body while making the auto-title linkable.
    const firstLine = (body.trim() || question || '')
      .split('\n', 1)[0]
      .replace(/^#+\s*/, '')
      .replace(/[\[\]]/g, '')
    const base = title.trim() || Array.from(firstLine).slice(0, 85).join('').trim() || label
    let name = base
    for (let i = 2; names.has(normalize(name)); i++) name = base + ' (' + i + ')'
    const now = Date.now()
    const note: Note = {
      ...old,
      id: old?.id ?? uid(),
      title: name,
      body: body.trim(),
      question,
      source,
      tags: [...new Set((draft.tags || []).map((t) => t.trim().replace(/^#/, '')).filter(Boolean))],
      links: (draft.links || []).filter((id) => data.notes.some((n) => n.id === id)),
      created: old?.created ?? now,
      updated: now,
    }
    // If the write fails, a retry updates the in-memory note without duplicating it.
    hold({ key, kind: 'note', draft: { ...draft, id: note.id, source } })
    write((d) => saveNote(d, old, note))
    finishDraft(store, key, () => {
      refresh()
      toast('Note saved · ' + label, { kind: 'note', id: note.id })
    })
  }

  const location = (
    <>
      <MapPin size={14} />
      {label}
    </>
  )
  return (
    <form
      aria-label="Margin note"
      className="reader-margin"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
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
        {held || source.quote || page !== source.page ? (
          <button type="button" title={'Go to ' + label} onClick={() => visit(source.page, source)}>
            {location}
          </button>
        ) : (
          <span>{location}</span>
        )}
        {held ? (
          <small>
            {writing ? 'Saving…' : transientOnly() ? 'Draft · until reload' : 'Draft · this tab'}
          </small>
        ) : (
          <kbd title="Write in the margin">M</kbd>
        )}
      </div>
      {source.quote && (
        <div className="reader-margin-quote">
          <span>{source.quote}</span>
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
        </div>
      )}
      <input
        type="text"
        value={title}
        readOnly={writing}
        aria-label="Title for margin note"
        aria-invalid={!!error}
        aria-describedby={error ? 'reader-margin-error' : undefined}
        placeholder="Title (optional)"
        onChange={(e) => change({ title: e.target.value })}
      />
      {question && (
        <small className="reader-margin-question" title={question}>
          <strong>Recall question</strong> · {question}
        </small>
      )}
      <textarea
        ref={input}
        rows={4}
        value={body}
        readOnly={writing}
        aria-label="Margin note"
        aria-keyshortcuts="M"
        placeholder="Write a margin note…"
        onChange={(e) => change({ body: e.target.value })}
      />
      {error && (
        <small id="reader-margin-error" role="alert">
          {error}
        </small>
      )}
      <div className="reader-margin-tools">
        <button
          type="button"
          disabled={writing}
          title="Add links, tags or preview your note"
          onClick={() =>
            show({
              kind: 'note',
              resume: key,
              draft: { ...draft, source: draft.source ?? pageSource() },
            })
          }
        >
          Full editor <ArrowUpRight size={15} />
        </button>
        <button
          type="submit"
          className="btn"
          disabled={empty || writing || !!error}
          title={'Save note (' + modifierKey + '+Enter)'}
          aria-keyshortcuts="Control+Enter Meta+Enter"
        >
          Save <kbd>{modifierKey} ↵</kbd>
        </button>
      </div>
    </form>
  )
}
