import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, BookOpen, Brackets, Undo2, X } from 'lucide-react'
import { createCard } from './scheduler'
import type { CardFormProps } from './types'
import './form.css'

type Selection = { side: 'front' | 'back'; start: number; end: number }

export default function CardForm({
  draft,
  cards,
  books,
  notes,
  onClose,
  onSave,
  onDraft,
}: CardFormProps) {
  const frontInput = useRef<HTMLTextAreaElement>(null)
  const backInput = useRef<HTMLTextAreaElement>(null)
  const [front, setFront] = useState(draft.front ?? '')
  const [back, setBack] = useState(draft.back ?? draft.source?.quote ?? '')
  const [deck, setDeck] = useState(draft.deck ?? 'General')
  const [noteId, setNoteId] = useState(draft.noteId ?? '')
  const [source, setSource] = useState(draft.source)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [previous, setPrevious] = useState<{ front: string; back: string } | null>(null)
  const [error, setError] = useState('')
  const decks = useMemo(() => [...new Set(cards.map((card) => card.deck))].sort(), [cards])
  const previousEdit = useRef({ front, back, deck, noteId, source })
  const rememberDraft = useEffectEvent(() => {
    onDraft?.({ ...draft, front, back, deck, noteId: noteId || undefined, source })
  })
  useEffect(() => {
    const prev = previousEdit.current
    if (
      prev.front === front &&
      prev.back === back &&
      prev.deck === deck &&
      prev.noteId === noteId &&
      prev.source === source
    )
      return
    previousEdit.current = { front, back, deck, noteId, source }
    rememberDraft()
  }, [front, back, deck, noteId, source])
  const book = books.find((item) => item.id === source?.bookId)
  const prompt = front.trim().toLowerCase()
  const duplicate =
    prompt &&
    cards.some(
      (card) => card.id !== draft.id && card.deck === deck.trim() && card.front.toLowerCase() === prompt,
    )

  function save() {
    if (!front.trim() || !back.trim()) {
      setError('Write both a prompt and an answer before saving.')
      if (!front.trim()) frontInput.current?.focus()
      else backInput.current?.focus()
      return
    }
    onSave(
      createCard({
        // A recovered edit must not rewind grades or flags recorded in the meantime.
        ...(cards.find((card) => card.id === draft.id) ?? draft),
        front,
        back,
        deck,
        source,
        noteId: noteId || undefined,
        updated: Date.now(),
      }),
    )
  }

  function rememberSelection(side: Selection['side'], input: HTMLTextAreaElement) {
    const { selectionStart: start, selectionEnd: end, value } = input
    const selected = value.slice(start, end).trim()
    const canHide = selected && selected !== value.trim()
    setSelection(canHide ? { side, start, end } : null)
  }

  function updateSides(nextFront: string, nextBack: string) {
    setFront(nextFront)
    setBack(nextBack)
    setSelection(null)
    setPrevious(null)
    setError('')
  }

  function hideSelection() {
    if (!selection) return
    const { side, start, end } = selection
    const text = side === 'front' ? front : back
    const selected = text.slice(start, end)
    const blank = selected.replace(/\S[\s\S]*\S|\S/, '[…]')
    const question = text.slice(0, start) + blank + text.slice(end)
    const answer = selected.trim()
    if (side === 'front') updateSides(question, [answer, back].filter(Boolean).join('\n\n'))
    else updateSides([front, question].filter(Boolean).join('\n\n'), answer)
    setPrevious({ front, back })
    frontInput.current?.focus()
  }

  return (
    <form
      className="lc-form"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onKeyDown={(event) => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key === 'Enter' &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) save()
        }
      }}
    >
      <h2>{draft.id ? 'Edit card' : 'Add card'}</h2>
      <div className="lc-form-fields">
        <label>
          Deck
          <input
            list="lc-decks"
            value={deck}
            onChange={(e) => setDeck(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder="General"
            autoComplete="off"
          />
          <datalist id="lc-decks">
            {decks.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <label>
          Linked note
          <select value={noteId} onChange={(e) => setNoteId(e.target.value)}>
            <option value="">None</option>
            {notes.map((note) => (
              <option key={note.id} value={note.id}>
                {note.title || 'Untitled note'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Front
        <textarea
          ref={frontInput}
          aria-label="Front"
          autoFocus
          data-initial-focus
          rows={3}
          value={front}
          onChange={(e) => updateSides(e.currentTarget.value, back)}
          onSelect={(e) => rememberSelection('front', e.currentTarget)}
          placeholder="Ask one specific question…"
        />
      </label>
      <div className="lc-form-tools">
        {previous ? (
          <button type="button" onClick={() => updateSides(previous.front, previous.back)}>
            <Undo2 size={14} />
            Undo blank
          </button>
        ) : (
          <button
            type="button"
            disabled={!selection}
            title="Select part of a sentence on either side to turn it into a fill-in-the-blank card."
            onMouseDown={(event) => event.preventDefault()}
            onClick={hideSelection}
          >
            <Brackets size={14} />
            Hide selection
          </button>
        )}
        <button type="button" onClick={() => updateSides(back, front)} disabled={!front && !back}>
          <ArrowDownUp size={14} />
          Swap sides
        </button>
      </div>
      <label>
        Back
        <textarea
          ref={backInput}
          aria-label="Back"
          rows={4}
          value={back}
          onChange={(e) => updateSides(front, e.currentTarget.value)}
          onSelect={(e) => rememberSelection('back', e.currentTarget)}
          placeholder="Write the answer in your own words…"
        />
      </label>
      {source && (
        <div className="lc-form-source">
          <BookOpen size={16} />
          <span title={source.quote}>
            {book?.title ?? 'Source'} · {book?.format === 'epub' ? 'Section' : 'Page'} {source.page}
          </span>
          <button
            type="button"
            onClick={() => setSource(undefined)}
            aria-label="Unlink source"
            title="Unlink source"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="lc-form-error">
          {error}
        </p>
      ) : duplicate ? (
        <p role="status">This deck already has a card with the same prompt.</p>
      ) : null}
      <div className="lc-form-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn primary">
          Save card <kbd aria-hidden="true">⌘ / Ctrl ↵</kbd>
        </button>
      </div>
    </form>
  )
}
