import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Undo2 } from 'lucide-react'
import { noteCard } from '../context'
import { formulas } from '../math/syntax'
import type { Note } from '../types'

type Side = 'front' | 'back'
type Props = {
  note: Note
  front: string
  back: string
  onUse: (side: Side, text: string) => void
}

// A fill-in-the-blank prompt and its hidden term belong together.
export function plainCardText(text: string) {
  return !/\[(?:…|\.{3})\]|\{\{c\d+::/i.test(text) && !formulas(text).length
}

// Only text is eligible for copying. The card owns its deck and citation.
export function linkedNoteText(note: Note) {
  const { front, back } = noteCard(note)
  const part = (label: string, text?: string) =>
    text?.trim() ? { label, text, plain: plainCardText(text) } : undefined
  return {
    front: part('Question', front),
    back: part(note.body.trim() ? 'Answer' : 'Answer from source quote', back),
  }
}

function NoteText({ label, text }: { label: string; text: string }) {
  const copy = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  useLayoutEffect(() => {
    const box = copy.current!
    const measure = () => setScrolls(box.scrollHeight > box.clientHeight)
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    measure()
    return () => observer.disconnect()
  }, [text])
  return (
    <div
      ref={copy}
      className="lc-linked-copy"
      dir="auto"
      role="region"
      aria-label={label}
      tabIndex={scrolls ? 0 : undefined}
    >
      {text}
    </div>
  )
}

export default function LinkedNoteComparison({ note, front, back, onUse }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [before, setBefore] = useState<Partial<Record<Side, string>>>({})
  const current = useMemo(() => (open ? linkedNoteText(note) : undefined), [note, open])

  function field(side: Side, value: string) {
    const question = side === 'front'
    const name = question ? 'question' : 'answer'
    const part = current?.[side]
    if (!part) return <p>This note has no {question ? 'recall question' : 'answer text'}.</p>
    const { label, text, plain } = part
    const matches = value.trim() === text.trim()
    const original = value === text ? before[side] : undefined
    const undo = original !== undefined
    return (
      <div className="lc-linked-field">
        <div>
          <strong>{label}</strong>
          {matches && <small>Matches {side}</small>}
          {!plain && !matches && <small>Edit manually for equations or blanks</small>}
          {plain && (!matches || undo) && (
            <button
              type="button"
              onClick={() => {
                setBefore({ ...before, [side]: undo ? undefined : value })
                onUse(side, original ?? text)
              }}
            >
              {undo && <Undo2 size={14} />}
              {undo ? 'Undo ' : 'Use '}
              {name}
            </button>
          )}
        </div>
        <NoteText label={label} text={text} />
      </div>
    )
  }

  return (
    <div className="lc-linked">
      <button
        type="button"
        className="lc-linked-toggle"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown size={15} />
        Compare with linked note
      </button>
      {open && (
        <div id={id} role="group" aria-label="Current linked note" className="lc-linked-note">
          <strong dir="auto">{note.title || 'Untitled note'}</strong>
          {field('front', front)}
          {field('back', back)}
          <p>Copying text keeps the card’s source and schedule. Save the card to keep edits.</p>
        </div>
      )}
    </div>
  )
}
