import type { KeyboardEvent, ReactNode } from 'react'
import { Flag, Highlighter, Layers, NotebookPen, Pin, Split, Trash2 } from 'lucide-react'
import { noteCard, useWorkspace } from '../context'
import type { Note, Source } from '../types'
import { setFlag, setMarkVisible } from '../zettel/references'
import { develop, isCapture, roleNames, roleOf } from '../zettel/roles'
import { entryPlace } from './bookLog'
import './bookNotebook.css'

// Bound previews in the reader panel as well as the full notebook. Always
// pass the original note or source to the editor, even for very long texts.
export function snippet(text: string, term = '', limit = 170) {
  const index = term ? text.toLowerCase().indexOf(term) : -1
  let start = Math.max(0, index - 35)
  if (start && /[\uDC00-\uDFFF]/.test(text[start])) start--
  let end = start + limit
  if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end++
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}

export function NoteRoleBadge({ note }: { note: Note }) {
  const role = roleOf(note)
  return (
    <span className="book-note-role" data-role={role}>
      {roleNames[role]}
    </span>
  )
}

// A text selection can retain focus on a previously active notebook button.
// Keep the reader's passage keys live until that selection is dismissed.
export function rowKey(event: KeyboardEvent<HTMLElement>) {
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    !(event.target instanceof HTMLButtonElement)
  )
    return
  if (event.currentTarget.closest('.reader')?.querySelector('.reader-action-buttons')) return
  return event.key
}

// Only the focused row owns its actions. Use the rendered shortcuts so that
// the keyboard cannot invoke a hidden or unavailable action.
export function rowShortcut(event: KeyboardEvent<HTMLElement>) {
  const key = rowKey(event)?.toUpperCase()
  if (!key || !['N', 'X', 'C', 'P', 'M'].includes(key)) return
  const action = event.currentTarget.querySelector<HTMLButtonElement>(
    '.book-row-actions button[aria-keyshortcuts="' + key + '"]',
  )
  if (!action || action.disabled) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) action.click()
}

export function FlagEntry({ entry, iconOnly }: { entry: Note; iconOnly?: boolean }) {
  const { write } = useWorkspace()
  const label = entry.flagged ? 'Remove flag' : 'Flag for Inbox'
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={!!entry.flagged}
      onClick={() => write((data) => setFlag(data, entry.id, !entry.flagged))}
    >
      <Flag size={15} fill={entry.flagged ? 'currentColor' : 'none'} />
      {!iconOnly && <span>{label}</span>}
    </button>
  )
}

export function NotebookActions({
  bookTitle,
  source,
  note,
  compact = false,
  colorHidden,
  comment,
  remove,
  children,
}: {
  bookTitle: string
  source: Source
  note?: Note
  compact?: boolean
  colorHidden?: boolean
  comment?: () => void
  remove?: () => void
  children?: ReactNode
}) {
  const { card, edit, show, write, data } = useWorkspace()
  const reference = note?.role === 'reference'
  const capture = note && isCapture(note)
  const kind = note ? roleNames[roleOf(note)].toLowerCase() : 'highlight'
  const editLabel = note?.body.trim() ? 'Edit comment' : 'Add comment'
  const material =
    source.quote ||
    (reference
      ? entryPlace(data.books.find((b) => b.id === source.bookId)?.format ?? 'pdf', source.page)
      : note?.title || bookTitle)
  return (
    <div
      className="book-row-actions"
      role="group"
      aria-label={kind[0].toUpperCase() + kind.slice(1) + ' actions for ' + snippet(material, '', 96)}
      data-compact={compact}
    >
      {(reference || !note) && (
        <button
          type="button"
          title={editLabel + (comment ? ' (M)' : ' (N)')}
          aria-keyshortcuts={comment ? 'M' : 'N'}
          onClick={comment ?? (() => edit(note ?? { source, role: 'reference' }))}
        >
          <NotebookPen size={14} /> {editLabel}
          {!compact && <kbd aria-hidden>N</kbd>}
        </button>
      )}
      {reference && <FlagEntry entry={note} />}
      {(!note || capture || !!note.body.trim()) && (
        <button
          type="button"
          title={!note || capture ? 'Create main note (X)' : 'Extract an idea from this main note (X)'}
          aria-label={!note || capture ? 'Create main note' : 'Extract idea'}
          aria-keyshortcuts="X"
          onClick={() =>
            !note ? edit({ source }) : show(capture ? develop(note) : { kind: 'extract', id: note.id })
          }
        >
          <Split size={14} /> {!note || capture ? 'Create main note' : 'Extract idea'}
          {!compact && <kbd aria-hidden>X</kbd>}
        </button>
      )}
      <button
        type="button"
        title={'Create flashcard from this ' + kind + ' (C)'}
        aria-label="Create flashcard"
        aria-keyshortcuts="C"
        onClick={() =>
          card(
            note ? { ...noteCard(note), deck: note.tags[0] || bookTitle } : { source, deck: bookTitle },
          )
        }
      >
        <Layers size={14} /> Create flashcard
        {!compact && <kbd aria-hidden>C</kbd>}
      </button>
      {children}
      <button
        type="button"
        className="book-row-pin"
        title="Add to Studio (P)"
        aria-label={(compact ? 'Pin ' : 'Add ') + kind + ' to Studio'}
        aria-keyshortcuts="P"
        onClick={() => show({ kind: 'pin', material: note ? { noteId: note.id } : { source } })}
      >
        <Pin size={14} />
        {!compact && (
          <>
            Studio <kbd aria-hidden>P</kbd>
          </>
        )}
      </button>
      {reference && colorHidden && (
        <button
          type="button"
          title="Show highlight color"
          aria-label="Show highlight color"
          onClick={() => write((data) => setMarkVisible(data, note.id, true))}
        >
          <Highlighter size={14} /> Show color
        </button>
      )}
      {(reference || remove) && (
        <button
          type="button"
          title="Review removal of this reference entry"
          aria-label="Review removal of reference entry"
          onClick={remove ?? (() => note && show({ kind: 'removeNote', id: note.id }))}
        >
          <Trash2 size={14} />
        </button>
      )}
    </div>
  )
}
