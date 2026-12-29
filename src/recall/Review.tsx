import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CalendarClock,
  CheckCheck,
  Flag,
  Keyboard,
  Layers,
  Pencil,
  RotateCcw,
  SkipForward,
  Undo2,
} from 'lucide-react'
import {
  dueCards,
  gradeCard,
  intervalLabel,
  nextDue,
  planBatch,
  previewIntervals,
  reviewQueue,
  reviewScope,
  tomorrow,
} from './scheduler'
import { RatingCounts, ratings, References, useClock, useMotions } from './shared'
import FigureView from './FigureView'
import { MathText } from '../math/MathText'
import type { Flashcard, Grade, ReviewLog, ReviewOptions, ReviewProps } from './types'
import './review.css'

interface Attempt {
  started: number
  revealed?: number
  answer: string
  typing: boolean
}

interface Entry {
  before: Flashcard
  attempt: Attempt
  grade?: Grade
  log?: ReviewLog
}

function startPass(cards: Flashcard[], options: ReviewOptions) {
  return {
    ids: reviewQueue(cards, options).map((card) => card.id),
    history: [] as Entry[],
    practice: !!options.practice,
  }
}

function freshAttempt(typing = false): Attempt {
  return { started: Date.now(), answer: '', typing }
}

function changedImage(before: Flashcard, after: Flashcard) {
  return before.figure !== after.figure && JSON.stringify(before.figure) !== JSON.stringify(after.figure)
}

export default function Review(props: ReviewProps) {
  const { cards, options, active, onEdit, onChange, onGrade, onUndo, onClose } = props
  const [pass, setPass] = useState(() => startPass(cards, options))
  const [attempt, setAttempt] = useState(() => freshAttempt())
  const now = useClock()
  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards])
  const completed = pass.history.length
  const remaining = useMemo(() => {
    const done = new Set(pass.history.map((entry) => entry.before.id))
    return pass.ids.filter((id) => !done.has(id) && byId.has(id))
  }, [pass, byId])
  const card = byId.get(remaining[0])
  const previousCard = useRef(card)
  const total = completed + remaining.length
  const last = pass.history.at(-1)
  const previous = last && byId.get(last.before.id)
  const canUndo = previous && (!last.log || last.log.at === previous.schedule?.lastReviewAt)
  const answer = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const reveal = attempt.revealed !== undefined
  const intervals = useMemo(() => {
    if (card && attempt.revealed !== undefined && !pass.practice)
      return previewIntervals(card, attempt.revealed)
  }, [card, attempt.revealed, pass.practice])

  useLayoutEffect(() => {
    busy.current = false
    if (stage.current) stage.current.scrollTop = 0
  }, [pass])

  // A different image or set of masks is a different prompt, even on the same card.
  useLayoutEffect(() => {
    const before = previousCard.current
    previousCard.current = card
    if (card && before?.id === card.id && changedImage(before, card)) {
      setAttempt((old) => freshAttempt(old.typing))
      if (stage.current) stage.current.scrollTop = 0
    }
  }, [card])

  useLayoutEffect(() => {
    const box = stage.current
    const target = reveal ? answer.current : box?.querySelector('textarea')
    if (!box || !target) return
    const bounds = target.getBoundingClientRect()
    const { top, bottom, height } = box.getBoundingClientRect()
    if (bounds.bottom <= bottom) return
    // Keep the newly uncovered labels in view alongside the answer.
    const distance = card?.figure
      ? Math.min(bounds.bottom - bottom + 12, bounds.top - top - height * 0.35)
      : bounds.top - top - 20
    box.scrollTop += Math.max(0, distance)
  }, [reveal, card?.id, card?.figure, attempt.typing])

  function show() {
    if (!reveal) setAttempt({ ...attempt, revealed: Date.now() })
  }

  function finishCard(grade?: Grade) {
    if (!card || busy.current || (grade && !reveal)) return
    busy.current = true
    const at = Date.now()
    const entry: Entry = { before: card, attempt, grade }
    if (!pass.practice) {
      if (grade) {
        const { card: reviewed, log } = gradeCard(
          card,
          grade,
          at,
          (attempt.revealed ?? at) - attempt.started,
        )
        entry.log = log
        onGrade(reviewed, log)
      } else {
        onChange({ ...card, buriedUntil: tomorrow(at), updated: at })
      }
    }
    setPass({ ...pass, history: [...pass.history, entry] })
    setAttempt(freshAttempt(attempt.typing))
  }

  function undo() {
    if (!last || !canUndo || busy.current) return
    busy.current = true
    if (!pass.practice) {
      // Undo scheduling separately from later edits, source changes and flags.
      const restored = {
        ...previous,
        due: last.before.due,
        schedule: last.before.schedule,
        buriedUntil: last.before.buriedUntil,
        updated: Date.now(),
      }
      if (last.log) onUndo(restored, last.log.id)
      else onChange(restored)
    }
    setPass({ ...pass, history: pass.history.slice(0, -1) })
    setAttempt(changedImage(last.before, previous) ? freshAttempt(last.attempt.typing) : last.attempt)
  }

  function flag() {
    if (card) onChange({ ...card, flagged: !card.flagged, updated: Date.now() })
  }

  function toggleTyping() {
    setAttempt({ ...attempt, typing: !attempt.typing })
  }

  useMotions(active, (key) => {
    if (key === 'escape') onClose()
    else if (key === 'z') undo()
    else if (!card) {
      if (key === 'enter' || key === ' ') onClose()
      else return false
    } else if (key === ' ' || key === 'enter') {
      if (reveal) finishCard(3)
      else show()
    } else if (key === 'b') finishCard()
    else if (key === 'f') flag()
    else if (key === 'e') onEdit(card)
    else if (key === 'i' && card.figure)
      stage.current?.querySelector<HTMLButtonElement>('[data-lc-zoom]')?.click()
    else if (key === 't' && !reveal) toggleTyping()
    else if (reveal && ['1', '2', '3', '4'].includes(key)) finishCard(Number(key) as Grade)
    else return false
    return true
  })

  function restart(settings: ReviewOptions) {
    setPass(startPass(cards, settings))
    setAttempt(freshAttempt(attempt.typing))
  }

  if (!card) {
    const grades = pass.history.flatMap((entry) => (entry.grade ? [entry.grade] : []))
    const misses = pass.history.filter((entry) => entry.grade === 1).map((entry) => entry.before.id)
    const skipped = pass.history.length - grades.length
    const batch = pass.practice ? undefined : options.batch
    const upcoming = pass.practice ? [] : reviewScope(cards, options)
    const queue = batch ? dueCards(upcoming, now) : []
    const nextSize = batch ? planBatch(queue, batch).cards.length : 0
    const due = upcoming.reduce(
      (min, item) => (batch?.newLimit === 0 && !item.schedule ? min : Math.min(min, nextDue(item))),
      Infinity,
    )
    const ready = due <= now
    const title = pass.practice
      ? 'Practice complete'
      : batch
        ? 'Short review complete'
        : 'Session complete'
    return (
      <section className="lc-review lc-finished" aria-label="Review summary">
        <div className="lc-summary">
          <div className="lc-mark">
            <CheckCheck size={32} strokeWidth={1.7} />
          </div>
          <h1>{completed ? title : 'No cards left'}</h1>
          <p>
            {grades.length} {grades.length === 1 ? 'card' : 'cards'}{' '}
            {pass.practice ? 'practiced' : 'reviewed'}
            {skipped > 0 && ' · ' + skipped + (pass.practice ? ' skipped' : ' buried until tomorrow')}
          </p>
          {grades.length > 0 && <RatingCounts grades={grades} />}
          {batch && (
            <p role="status">
              {queue.length
                ? queue.length + (queue.length === 1 ? ' card' : ' cards') + ' left in this queue.'
                : 'Nothing else is due in this queue.'}
              {queue.length > 0 && !ready && ' Only new cards remain.'}
            </p>
          )}
          {pass.practice && <p>Your review schedule is unchanged.</p>}
          {!batch && ready && <p>More cards are ready to review.</p>}
          {!ready && Number.isFinite(due) && <p>Next review in {intervalLabel(due - now)}.</p>}
          <div className="lc-summary-actions">
            {ready && (
              <button className="btn" onClick={() => restart(options)}>
                {batch ? 'Next ' + nextSize + (nextSize === 1 ? ' card' : ' cards') : 'Review now'}
              </button>
            )}
            {misses.length > 0 && (
              <button className="btn" onClick={() => restart({ ids: misses, practice: true })}>
                <RotateCcw size={16} />
                Practice misses
              </button>
            )}
            <button className="btn primary" onClick={onClose}>
              Done
            </button>
          </div>
          {canUndo && (
            <button className="lc-undo" onClick={undo} title="Undo (Z)">
              <Undo2 size={15} />
              Undo last action
            </button>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="lc-review" aria-label={pass.practice ? 'Practice' : 'Review'}>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {reveal
          ? 'Answer. ' + card.back + (card.figure?.description ? '. ' + card.figure.description : '')
          : 'Question ' + (completed + 1) + ' of ' + total + '. ' + card.front}
      </span>
      <div className="lc-review-top">
        <button className="lc-exit" title="End session (Esc)" onClick={onClose}>
          <ArrowLeft size={17} />
          End session
        </button>
        <div
          className="lc-progress"
          aria-label="Session progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
        >
          <span style={{ width: (completed / total) * 100 + '%' }} />
        </div>
        <span className="lc-progress-label">
          {completed + 1} / {total}
        </span>
        <button className="lc-undo" title="Undo (Z)" onClick={undo} disabled={!canUndo}>
          <Undo2 size={17} />
          Undo
        </button>
      </div>
      <div className="lc-stage" ref={stage}>
        <article className="lc-sheet" key={card.id}>
          <header>
            <div className="lc-deck-name">
              <Layers size={16} />
              <span>{card.deck}</span>
            </div>
            <div className="lc-toolbar">
              <button
                className="icon-btn"
                title="Flag card (F)"
                aria-label="Flag card"
                aria-pressed={!!card.flagged}
                onClick={flag}
              >
                <Flag size={17} fill={card.flagged ? 'currentColor' : 'none'} />
              </button>
              <button
                className="icon-btn"
                title="Edit card (E)"
                aria-label="Edit card"
                onClick={() => onEdit(card)}
              >
                <Pencil size={17} />
              </button>
              <button
                className="icon-btn"
                title={pass.practice ? 'Skip card (B)' : 'Bury until tomorrow (B)'}
                aria-label={pass.practice ? 'Skip card' : 'Bury until tomorrow'}
                onClick={() => finishCard()}
              >
                {pass.practice ? <SkipForward size={18} /> : <CalendarClock size={18} />}
              </button>
            </div>
          </header>
          <div className="lc-question">
            <span className="lc-cue">{pass.practice ? 'Practice' : 'Question'}</span>
            <h1 id="recall-question" className={card.front.length > 160 ? 'lc-long' : ''}>
              <MathText text={card.front} />
            </h1>
            {card.figure && (
              <FigureView figure={card.figure} getBlob={props.getBlob} revealed={reveal} />
            )}
            {!reveal && attempt.typing && (
              <textarea
                autoFocus
                aria-label="Your answer"
                aria-describedby="recall-question"
                placeholder="Try from memory. Press Enter to reveal."
                value={attempt.answer}
                onChange={(e) => setAttempt({ ...attempt, answer: e.currentTarget.value })}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!e.repeat) {
                      if (e.key === 'Escape') toggleTyping()
                      else show()
                    }
                  }
                }}
              />
            )}
          </div>
          {reveal && (
            <div className="lc-solution" ref={answer}>
              {attempt.typing && attempt.answer.trim() && (
                <div className="lc-response">
                  <span className="lc-cue">Your answer</span>
                  <p>
                    <MathText text={attempt.answer} />
                  </p>
                </div>
              )}
              <div className="lc-answer-copy">
                <span className="lc-cue">Answer</span>
                <p>
                  <MathText text={card.back} />
                </p>
              </div>
              <References {...props} card={card} />
            </div>
          )}
        </article>
      </div>
      <div className="lc-controls">
        {reveal ? (
          <>
            <div className="lc-ratings">
              {ratings.map(({ grade, title, description }) => (
                <button
                  key={grade}
                  className={'lc-grade-' + grade}
                  title={description}
                  onClick={() => finishCard(grade)}
                >
                  <div>
                    <kbd aria-hidden="true">{grade}</kbd>
                    {title}
                  </div>
                  {intervals && <small>{intervalLabel(intervals[grade])}</small>}
                </button>
              ))}
            </div>
            <p>
              {pass.practice
                ? 'Practice leaves your schedule unchanged.'
                : 'Missed it? Choose Again. Use Hard for a correct answer that took effort.'}
            </p>
          </>
        ) : (
          <>
            <button className="btn primary lc-show" onClick={show}>
              Show answer <kbd aria-hidden="true">Space</kbd>
            </button>
            <button className="lc-type" onClick={toggleTyping}>
              <Keyboard size={16} />
              {attempt.typing ? 'Answer mentally' : 'Type answer'} <kbd aria-hidden="true">T</kbd>
            </button>
            {pass.practice && <p>Practice leaves your schedule unchanged.</p>}
          </>
        )}
      </div>
    </section>
  )
}
