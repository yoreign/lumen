import type { KeyboardEvent, ReactNode } from 'react'
import { Layers, NotebookPen, Pin, Split } from 'lucide-react'
import { noteCard, useWorkspace } from '../context'
import type { Note, Source } from '../types'
import { develop, isCapture, roleNames, roleOf } from '../zettel/roles'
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
  if (!key || !['N', 'X', 'C', 'P'].includes(key)) return
  const action = event.currentTarget.querySelector<HTMLButtonElement>(
    '.book-row-actions button[aria-keyshortcuts="' + key + '"]',
  )
  if (!action || action.disabled) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) action.click()
}

export function NotebookActions({
  bookTitle,
  source,
  note,
  compact = false,
  children,
}: {
  bookTitle: string
  source: Source
  note?: Note
  compact?: boolean
  children?: ReactNode
}) {
  const { card, edit, show } = useWorkspace()
  const capture = note && isCapture(note)
  const kind = note ? 'note' : 'highlight'
  return (
    <div
      className="book-row-actions"
      role="group"
      aria-label={
        note
          ? 'Note actions for ' + snippet(note.title)
          : 'Highlight actions for ' + snippet(source.quote, '', 96)
      }
      data-compact={compact}
    >
      {note ? (
        (capture || !!note.body.trim()) && (
          <button
            type="button"
            title={capture ? 'Develop a linked main note (X)' : 'Extract an idea from this note (X)'}
            aria-label={capture ? 'Develop a main note' : 'Extract idea'}
            aria-keyshortcuts="X"
            onClick={() => show(capture ? develop(note) : { kind: 'extract', id: note.id })}
          >
            <Split size={14} /> {capture ? 'Develop' : 'Extract'}
            {!compact && <kbd aria-hidden>X</kbd>}
          </button>
        )
      ) : (
        <button
          type="button"
          title="Write a reference note about this highlight (N)"
          aria-keyshortcuts="N"
          onClick={() => edit({ source, role: 'reference' })}
        >
          <NotebookPen size={14} /> {compact ? 'Note' : 'Reference note'}
          {!compact && <kbd aria-hidden>N</kbd>}
        </button>
      )}
      <button
        type="button"
        title={'Make a card from this ' + kind + ' (C)'}
        aria-keyshortcuts="C"
        onClick={() =>
          card(
            note ? { ...noteCard(note), deck: note.tags[0] || bookTitle } : { source, deck: bookTitle },
          )
        }
      >
        <Layers size={14} /> {compact ? 'Card' : 'Make card'}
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
    </div>
  )
}
