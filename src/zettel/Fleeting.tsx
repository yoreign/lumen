import { NoteCoach } from '../assistant/Coach'
import { useState } from 'react'
import { Feather } from 'lucide-react'
import { useWorkspace } from '../context'
import { normalize } from '../links'
import { saveNote } from '../versions'
import { modifierKey, uid } from '../utils'
import type { Note } from '../types'
import { captureTitle } from './roles'
import './roles.css'

export function Fleeting({
  draft,
  onDraft,
  onFinish,
}: {
  draft: Partial<Note>
  onDraft: (draft: Partial<Note>) => void
  onFinish: (savedId?: string) => void
}) {
  const { data, write } = useWorkspace()
  const [text, setText] = useState(draft.body ?? '')
  function save() {
    const body = text.trim()
    if (!body) return
    const now = Date.now()
    const title = captureTitle(
      body,
      new Set(data.notes.map((note) => normalize(note.title))),
      'Fleeting note',
    )
    const note: Note = {
      id: uid(),
      title,
      body,
      tags: [],
      links: [],
      role: 'fleeting',
      created: now,
      updated: now,
    }
    write((d) => saveNote(d, undefined, note))
    onFinish(note.id)
  }
  return (
    <form
      className="stack jot-form"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' &&
          (event.ctrlKey || event.metaKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault()
          if (!event.repeat) save()
        }
      }}
    >
      <h2 className="row">
        <Feather size={21} /> New fleeting note
      </h2>
      <textarea
        aria-label="Fleeting thought"
        dir="auto"
        autoFocus
        rows={5}
        placeholder="What just occurred to you?"
        value={text}
        onChange={(event) => {
          const body = event.currentTarget.value
          setText(body)
          onDraft({ role: 'fleeting', body })
        }}
      />
      <p className="muted">Find this in your Inbox when you’re ready to develop it.</p>
      <NoteCoach
        draft={{ role: 'fleeting', body: text }}
        onChange={(changes) => {
          if (changes.body !== undefined) {
            setText(changes.body)
            onDraft({ role: 'fleeting', body: changes.body })
          }
        }}
      />
      <div className="modal-actions">
        <button className="btn" type="button" onClick={() => onFinish()}>
          Cancel
        </button>
        <button className="btn primary" disabled={!text.trim()}>
          Save to Inbox <kbd aria-hidden>{modifierKey} ↵</kbd>
        </button>
      </div>
    </form>
  )
}
