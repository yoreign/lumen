import { useLayoutEffect, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, BookOpen, Brackets, ImagePlus, Undo2, X } from 'lucide-react'
import { prepareFigure } from '../figures'
import { useEditorFocus } from '../navigation/useEditorFocus'
import { modifierKey, uid } from '../utils'
import { sameSource } from '../versions'
import { NoteSelect } from '../NoteSelect'
import FigureEditor from './FigureEditor'
import EquationField from './EquationField'
import CardIdeas, { type IdeaControls } from './CardIdeas'
import LinkedNoteComparison from './LinkedNoteComparison'
import { plainCardText } from './linkedText'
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
  getBlob,
  missingImage,
  compareLinked,
}: CardFormProps & { missingImage?: boolean }) {
  const { imageData: incoming, ...initial } = draft
  const frontInput = useRef<HTMLTextAreaElement>(null)
  const backInput = useRef<HTMLTextAreaElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const imageButton = useRef<HTMLButtonElement>(null)
  const focusAfterEdit = useEditorFocus()
  const ideas = useRef<IdeaControls>(null)
  const upload = useRef(0)
  const [figure, setFigure] = useState(draft.figure)
  const [imageData, setImageData] = useState(incoming)
  const reattach = missingImage && figure && !imageData
  const [preparing, setPreparing] = useState(false)
  const [focusImage, setFocusImage] = useState(false)
  const [imageError, setImageError] = useState('')
  const [front, setFront] = useState(draft.front ?? '')
  const [back, setBack] = useState(draft.back ?? draft.source?.quote ?? '')
  const [deck, setDeck] = useState(
    () => draft.deck ?? books.find((b) => b.id === draft.source?.bookId)?.title ?? 'General',
  )
  const [noteId, setNoteId] = useState(draft.noteId ?? '')
  const [openComparison, setOpenComparison] = useState(compareLinked)
  const [source, setSource] = useState(draft.source)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [previous, setPrevious] = useState<{ front: string; back: string; idea?: boolean } | null>(null)
  const [error, setError] = useState('')
  const decks = useMemo(() => [...new Set(cards.map((card) => card.deck))].sort(), [cards])
  const linkedNote = useMemo(() => notes.find((note) => note.id === noteId), [notes, noteId])
  const saved = useMemo(
    () => (draft.id ? cards.find((card) => card.id === draft.id) : undefined),
    [cards, draft.id],
  )
  const plainSaved = useMemo(
    () => saved && !saved.figure && plainCardText(saved.front) && plainCardText(saved.back),
    [saved],
  )
  const compareNote =
    linkedNote &&
    saved &&
    plainSaved &&
    !figure &&
    !preparing &&
    (front === saved.front || plainCardText(front)) &&
    (back === saved.back || plainCardText(back))
  const [alternate, rememberAnswer] = useState<string>()
  const own = draft.id ? undefined : linkedNote?.body.trim()
  const quote = source?.quote
  const differentSource = !!(
    !draft.id &&
    !figure &&
    source &&
    linkedNote &&
    !sameSource(source, linkedNote.source)
  )
  const hasChoice = !!(
    !draft.id &&
    quote &&
    own &&
    own !== quote &&
    linkedNote?.id === draft.noteId &&
    !differentSource &&
    linkedNote?.source?.quote === quote
  )
  function chooseAnswer(answer: string) {
    if (answer === back) return
    // Switching source text is part of trying an idea. Keep the learner's
    // last answer and the undo point until they edit the card themselves.
    const edited = previous?.idea ? previous.back : back
    if (edited !== own && edited !== quote && edited.trim()) rememberAnswer(edited)
    updateSides(front, answer)
    if (previous?.idea) setPrevious(previous)
  }

  const fields = { front, back, deck, noteId, source, figure, imageData }
  // A crop arriving from the reader is already an edit, even before the first keystroke.
  const previousEdit = useRef<typeof fields | null>(incoming ? null : fields)
  const rememberDraft = useEffectEvent(() => {
    onDraft?.({ ...initial, ...fields, noteId: noteId || undefined })
  })
  useLayoutEffect(() => {
    const prev = previousEdit.current
    if (
      prev &&
      prev.front === front &&
      prev.back === back &&
      prev.deck === deck &&
      prev.noteId === noteId &&
      prev.source === source &&
      prev.figure === figure &&
      prev.imageData === imageData
    )
      return
    previousEdit.current = fields
    rememberDraft()
  }, [front, back, deck, noteId, source, figure, imageData])
  useEffect(
    () => () => {
      upload.current++
    },
    [],
  )
  const book = books.find((item) => item.id === source?.bookId)
  const prompt = front.trim().toLowerCase()
  const prompts = useMemo(() => {
    const names = new Map<string, string>()
    const selected = deck.trim() || 'General'
    for (const card of cards) {
      if (card.id === draft.id) continue
      if (
        card.deck !== selected &&
        !(noteId && card.noteId === noteId) &&
        !(source && card.source && sameSource(source, card.source))
      )
        continue
      const name = card.front.trim().toLowerCase()
      if (card.deck === selected || !names.has(name)) names.set(name, card.deck)
    }
    return names
  }, [cards, deck, draft.id, noteId, source])
  const duplicate = prompt && prompts.get(prompt)

  function save() {
    if (preparing || reattach) return
    if (!front.trim() || !back.trim()) {
      setError('Write both a prompt and an answer before saving.')
      if (!front.trim()) frontInput.current?.focus()
      else backInput.current?.focus()
      return
    }
    // The file namespace can include an attachment or book from a
    // replacement library that happened to use the same identifier.
    const needsId =
      imageData &&
      figure &&
      (cards.some((card) => card.figure?.id === figure.id) || books.some((b) => b.id === figure.id))
    onSave(
      createCard({
        // A recovered edit must not rewind grades or flags recorded in the meantime.
        ...(saved ?? initial),
        front,
        back,
        deck,
        source,
        figure: needsId ? { ...figure, id: 'fig-' + uid() } : figure,
        noteId: linkedNote?.id,
        updated: Date.now(),
      }),
      figure ? imageData : undefined,
    )
  }

  async function attach(file?: File, pasted = false) {
    if (!file) return
    const token = ++upload.current
    setPreparing(true)
    setImageError('')
    try {
      const next = await prepareFigure(file)
      if (token !== upload.current) return
      if (reattach && (next.figure.width !== figure.width || next.figure.height !== figure.height)) {
        setImageError(
          'The dimensions differ. Choose the original image or remove the masks and image first.',
        )
        return
      }
      setFocusImage(!pasted)
      setFigure((current) => (reattach && current ? { ...current, id: next.figure.id } : next.figure))
      setImageData(next.imageData)
    } catch (err) {
      if (token === upload.current)
        setImageError(err instanceof Error ? err.message : 'Could not add this image.')
    } finally {
      if (token === upload.current) setPreparing(false)
    }
  }

  function removeImage() {
    upload.current++
    setPreparing(false)
    setImageError('')
    setFigure(undefined)
    setImageData(undefined)
    focusAfterEdit(() => imageButton.current?.focus())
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

  function applyNoteText(side: Selection['side'], text: string) {
    const question = side === 'front'
    updateSides(question ? text : front, question ? back : text)
    const input = question ? frontInput : backInput
    focusAfterEdit(() => input.current?.focus())
  }

  function applyIdea(nextFront: string, nextBack: string) {
    updateSides(nextFront, nextBack)
    // Trying several suggestions is one edit. Undo returns to the learner's text.
    setPrevious(previous?.idea ? previous : { front, back, idea: true })
    const input = nextBack ? frontInput : backInput
    focusAfterEdit(() => {
      input.current?.focus()
      input.current?.scrollIntoView({ block: 'nearest' })
    })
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
      className={'lc-form' + (figure ? ' has-figure' : '')}
      onPaste={(event) => {
        const file = Array.from(event.clipboardData.files).find((entry) =>
          entry.type.startsWith('image/'),
        )
        if (file) {
          event.preventDefault()
          void attach(file, true)
        }
      }}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || !(event.metaKey || event.ctrlKey))
          return
        if (event.key === 'Enter') {
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) save()
        } else if (
          ideas.current &&
          !event.altKey &&
          (event.code === 'Period' || event.key === '.' || (event.shiftKey && event.key === '>'))
        ) {
          event.preventDefault()
          event.stopPropagation()
          if (event.repeat) return
          if (event.shiftKey) ideas.current.apply()
          else ideas.current.next()
        }
      }}
    >
      <h2>{draft.id ? 'Edit card' : 'Add card'}</h2>
      <input
        type="file"
        hidden
        ref={imageInput}
        aria-label="Image file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          void attach(event.currentTarget.files?.[0])
          event.currentTarget.value = ''
        }}
      />
      <div className="lc-form-body">
        <div className="lc-card-copy">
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
            <div className="lc-note-field">
              <span>Linked note</span>
              <NoteSelect
                items={notes}
                value={linkedNote}
                choose={(id) => {
                  setOpenComparison(false)
                  setNoteId(id)
                }}
                label="Linked note"
                optional
                emptyLabel="None"
                placeholder="Find title…"
              />
            </div>
          </div>
          {compareNote && (
            <LinkedNoteComparison
              key={linkedNote.id}
              initiallyOpen={openComparison}
              differentSource={!!source && !sameSource(source, linkedNote.source)}
              note={linkedNote}
              front={front}
              back={back}
              onUse={applyNoteText}
            />
          )}
          <EquationField
            label="Front"
            input={frontInput}
            text={front}
            change={(value) => updateSides(value, back)}
          >
            <textarea
              ref={frontInput}
              aria-label="Front"
              autoFocus={!openComparison || !compareNote}
              data-initial-focus={!openComparison || !compareNote || undefined}
              rows={3}
              value={front}
              onChange={(e) => updateSides(e.currentTarget.value, back)}
              onSelect={(e) => rememberSelection('front', e.currentTarget)}
              placeholder="Ask one specific question…"
            />
          </EquationField>
          <EquationField
            label="Back"
            input={backInput}
            text={back}
            change={(value) => updateSides(front, value)}
          >
            <textarea
              ref={backInput}
              aria-label="Back"
              rows={4}
              value={back}
              onChange={(e) => updateSides(front, e.currentTarget.value)}
              onSelect={(e) => rememberSelection('back', e.currentTarget)}
              placeholder="Write the answer in your own words…"
            />
          </EquationField>
          {hasChoice && (
            <div className="lc-answer-origin" role="group" aria-label="Answer text">
              <span>Use</span>
              <button type="button" aria-pressed={back === own} onClick={() => chooseAnswer(own)}>
                My note
              </button>
              <button type="button" aria-pressed={back === quote} onClick={() => chooseAnswer(quote)}>
                Source quote
              </button>
              {alternate && (
                <button
                  type="button"
                  aria-pressed={back === alternate}
                  onClick={() => chooseAnswer(alternate)}
                >
                  Edited answer
                </button>
              )}
            </div>
          )}
          <div className="lc-form-tools">
            {previous ? (
              <button
                type="button"
                onClick={() => {
                  updateSides(previous.front, previous.back)
                  frontInput.current?.focus()
                }}
              >
                <Undo2 size={14} />
                {previous.idea ? 'Undo idea' : 'Undo blank'}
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
            {!figure && (
              <button
                type="button"
                ref={imageButton}
                title="Choose a PNG, JPEG or WebP, or paste an image into the card"
                disabled={preparing}
                onClick={() => imageInput.current?.click()}
              >
                <ImagePlus size={15} /> Add image
              </button>
            )}
          </div>
          {!draft.id && !figure && !preparing && (own || quote?.trim()) && (
            <CardIdeas
              key={noteId + '/' + (source?.bookId ?? '')}
              ref={ideas}
              note={linkedNote}
              quote={quote}
              differentSource={differentSource}
              front={front}
              back={back}
              onUse={applyIdea}
            />
          )}
          {preparing && <p role="status">Preparing image…</p>}
          {reattach && (
            <p role="alert" className="lc-form-error">
              The original image is missing from this draft. Use Replace image to reattach the same{' '}
              {figure.width} × {figure.height} picture and keep the masks and descriptions, or remove the
              image before saving.
            </p>
          )}
          {imageError && (
            <p role="alert" className="lc-form-error">
              {imageError}
            </p>
          )}
          {source && (
            <div className="lc-form-source">
              <BookOpen size={16} />
              <span title={source.quote}>
                {book?.title ?? 'Source'} · {book?.format === 'epub' ? 'Section' : 'Page'} {source.page}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSource(undefined)
                  backInput.current?.focus({ preventScroll: true })
                }}
                aria-label="Unlink source"
                title="Unlink source"
                className={differentSource ? 'lc-idea-unlink' : undefined}
              >
                <X size={15} />
                {differentSource && 'Unlink source'}
              </button>
            </div>
          )}
        </div>
        {figure && (
          <FigureEditor
            key={figure.id}
            figure={figure}
            imageData={imageData}
            focusOnMount={focusImage}
            getBlob={getBlob}
            onChange={setFigure}
            onReplace={() => imageInput.current?.click()}
            onRemove={removeImage}
          />
        )}
      </div>
      <div className="sticky-actions">
        {error ? (
          <p role="alert" className="lc-form-error">
            {error}
          </p>
        ) : duplicate ? (
          <p role="status">
            {duplicate === (deck.trim() || 'General')
              ? 'This deck already has a card with the same prompt.'
              : 'The same material already has this prompt in “' + duplicate + '”.'}
          </p>
        ) : null}
        <div className="lc-form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={preparing || reattach}>
            Save card <kbd aria-hidden="true">{modifierKey} ↵</kbd>
          </button>
        </div>
      </div>
    </form>
  )
}
