import {
  lazy,
  Suspense,
  useCallback,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react'
import { ChevronDown, ChevronRight, CornerDownRight, Lightbulb } from 'lucide-react'
import type { DraftSession } from '../assistant/CardAdvisor'
import { MathText } from '../math/MathText'
import type { Note } from '../types'
import { modifierKey } from '../utils'
import { suggestCards, type SuggestionKind } from './suggestions'
import './cardIdeas.css'

const CardAdvisor = lazy(() =>
  import('../assistant/CardAdvisor').then(({ CardAdvisor }) => ({ default: CardAdvisor })),
)

export type IdeaControls = { next: () => void; apply: () => void }
type Props = {
  ref: Ref<IdeaControls>
  note?: Note
  quote?: string
  selected?: boolean
  copiedFront?: boolean
  copiedBack?: boolean
  withholdCoach?: boolean
  differentSource: boolean
  front: string
  back: string
  onSession: (session?: DraftSession) => void
  onUse: (front: string, back: string) => void
}

const labels: Record<SuggestionKind, string> = {
  question: 'Question',
  definition: 'Definition',
  reverse: 'Name the term',
  equation: 'Equation',
  gap: 'Fill the gap',
  explain: 'Explain',
  fallback: 'Front idea',
}

export default function CardIdeas({
  ref,
  note,
  quote,
  selected,
  copiedFront,
  copiedBack,
  withholdCoach,
  differentSource,
  front,
  back,
  onSession,
  onUse,
}: Props) {
  const warningId = useId()
  const templateId = useId()
  const [templates, setTemplates] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const toggleAI = useCallback((expanded: boolean) => {
    setDrafting(expanded)
    if (expanded) setTemplates(false)
  }, [])
  const body = note?.body.trim() ?? ''
  const passage = quote?.trim() ?? ''
  const both = !!(body && passage && body !== passage)
  // The switch controls the preview only. Neither typing nor applying a suggestion
  // should regenerate or silently advance the choices.
  // A chosen citation may have a separate personal comment. Start with the
  // passage even if a handwritten answer was already in the editor.
  const [preferQuote, setQuote] = useState(
    () => both && (note?.role === 'reference' || back.trim() === passage),
  )
  const fromQuote = !body || (both && preferQuote)
  const text = fromQuote ? passage : body
  const context = fromQuote ? undefined : note
  const choices = useMemo(() => {
    const items = suggestCards({
      text,
      title: context?.role === 'reference' ? undefined : context?.title,
      cue: context?.question,
    }).filter((item) => item.front)
    // A saved recall question normally occupies the editor already.
    if (context?.question && items[0]?.front === context.question.trim() && items.length > 1)
      return [...items.slice(1), items[0]]
    return items
  }, [text, context])
  const [position, setPosition] = useState(0)
  const index = position < choices.length ? position : 0
  const current = choices[index]
  // A question copied from the source can start on the back. Move it to the
  // front, but never clear an answer the learner wrote in the meantime.
  const frontOnly = current?.kind === 'fallback'
  const keepBack = frontOnly && !!back.trim() && !(copiedBack && back.trim() === text)
  const nextBack = keepBack ? back : current?.back
  const same = current && current.front === front && nextBack === back
  const hint = keepBack ? (same ? '' : 'Keeps your answer.') : current?.hint
  const panel = useRef<HTMLElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const [scrollable, setScrollable] = useState(false)

  useLayoutEffect(() => {
    const box = preview.current
    if (!box || !box.firstElementChild) return
    box.scrollTop = 0
    const observer = new ResizeObserver(() => setScrollable(box.scrollHeight > box.clientHeight))
    observer.observe(box)
    observer.observe(box.firstElementChild)
    return () => observer.disconnect()
  }, [current, templates])

  function next() {
    if (drafting) return
    setTemplates(true)
    if (choices.length > 1) setPosition((index + 1) % choices.length)
    requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest' }))
  }
  function apply() {
    if (drafting) return
    setTemplates(true)
    if (current && !same) onUse(current.front, nextBack)
  }
  useImperativeHandle(ref, () => ({ next, apply }))

  const writing = note?.role === 'reference' ? 'My comment' : 'My note'
  const sourcePicker = both && (
    <div className="model-segments lc-draft-picker" role="group" aria-label="Draft from">
      <span>Draft from</span>
      {[true, false].map((quote) => (
        <button
          type="button"
          key={String(quote)}
          aria-pressed={fromQuote === quote}
          onClick={() => {
            setQuote(quote)
            setPosition(0)
          }}
        >
          {quote ? 'Passage' : writing}
        </button>
      ))}
    </div>
  )
  return (
    <section ref={panel} className="lc-ideas" aria-label="Flashcard ideas">
      {differentSource && (
        <div className="lc-idea-source" role="status" id={warningId}>
          The linked note doesn’t cite this exact source. Applying a draft keeps the citation below.
        </div>
      )}
      <div className="lc-draft-tools">
        {!withholdCoach && (
          <Suspense fallback={null}>
            <CardAdvisor
              text={text}
              sourceLabel={selected ? 'Selected text' : fromQuote ? 'Source passage' : writing}
              sourcePicker={sourcePicker}
              onExpanded={toggleAI}
              onSession={onSession}
              front={front}
              back={back}
              copiedFront={copiedFront}
              copiedBack={copiedBack}
              onUse={onUse}
              warning={differentSource ? warningId : undefined}
            />
          </Suspense>
        )}
        {!drafting && (
          <button
            type="button"
            className="inline-action lc-template-toggle"
            aria-expanded={templates}
            aria-controls={templateId}
            onClick={() => setTemplates(!templates)}
          >
            <Lightbulb size={15} aria-hidden /> Quick templates <ChevronDown size={13} aria-hidden />
          </button>
        )}
      </div>
      <div className="lc-templates" id={templateId} hidden={!templates}>
        {sourcePicker}
        <small className="lc-template-hint">
          Offline template · {frontOnly ? 'Fills the front' : 'Fills both sides'} · You can undo changes
        </small>
        <div className="lc-ideas-bar">
          <strong>{current ? labels[current.kind] : 'Flashcard idea'}</strong>
          {selected && <span>From selection</span>}

          {current && (
            <div className="lc-idea-actions">
              {choices.length > 1 && (
                <>
                  <span>
                    {index + 1} / {choices.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next idea"
                    aria-keyshortcuts="Control+. Meta+."
                    onClick={next}
                  >
                    Next <ChevronRight size={13} aria-hidden />
                    <kbd aria-hidden>{modifierKey} .</kbd>
                  </button>
                </>
              )}
              <button
                type="button"
                className="lc-idea-use"
                aria-keyshortcuts="Control+Shift+. Meta+Shift+."
                aria-describedby={differentSource ? warningId : undefined}
                disabled={same}
                onClick={apply}
              >
                {same ? 'In editor' : frontOnly ? 'Use front' : 'Use template'}
                {!same && <kbd aria-hidden>{modifierKey} ⇧ .</kbd>}
              </button>
            </div>
          )}
        </div>

        <div
          ref={preview}
          className="lc-idea-preview"
          aria-live="polite"
          aria-atomic="true"
          tabIndex={scrollable ? 0 : undefined}
        >
          {current ? (
            <div>
              <div dir="auto">
                <span className="sr-only">{labels[current.kind]} suggestion. Front. </span>
                <MathText text={current.front} />
              </div>
              {current.back && (
                <div className="lc-idea-answer">
                  <CornerDownRight size={14} aria-hidden />
                  <span dir="auto">
                    <span className="sr-only">Back. </span>
                    <MathText text={current.back} />
                  </span>
                </div>
              )}
              {hint && <small>{hint}</small>}
            </div>
          ) : (
            <small>Write a question or select part of the answer and choose Hide selection.</small>
          )}
        </div>
      </div>
    </section>
  )
}
