import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { updateVisit } from '../navigation/visit'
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
import { gradeCard, previewIntervals } from './fsrs'
import {
  canPractice,
  dueCards,
  intervalLabel,
  nextDue,
  planBatch,
  reviewQueue,
  reviewScope,
  tomorrow,
} from './scheduler'
import { RatingCounts, ratings, References, useClock, useMotions } from './shared'
import { advanceQueue, introducedToday, newSlots, planDue } from './daily'
import { compareText, type TextRun } from './compareText'
import { earlierAnswer } from './linkedText'
import FigureView from './FigureView'
import { MathText } from '../math/MathText'
import { PracticeCoach, RecallCoach } from '../assistant/Coach'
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

function startPass({ cards, logs, dailyNew }: ReviewProps, options: ReviewOptions) {
  const now = Date.now()
  const available = reviewQueue(cards, options, now)
  const queue =
    options.practice || options.allDue
      ? available
      : planDue(available, introducedToday(logs, now), dailyNew).cards
  return {
    ids: queue.map((card) => card.id),
    history: [] as Entry[],
    practice: !!options.practice,
    compare: false,
    options,
  }
}

function freshAttempt(typing = false): Attempt {
  return { started: Date.now(), answer: '', typing }
}

function answerLine(text: string, runs?: TextRun[]) {
  return (
    <p dir="auto">
      {runs ? (
        runs.map((run, i) => (run.changed ? <mark key={i}>{run.text}</mark> : run.text))
      ) : (
        <MathText text={text} />
      )}
    </p>
  )
}

function changedPrompt(before: Flashcard, after: Flashcard) {
  return (
    before.front !== after.front ||
    before.back !== after.back ||
    (before.figure !== after.figure && JSON.stringify(before.figure) !== JSON.stringify(after.figure))
  )
}

type Session = { pass: ReturnType<typeof startPass>; attempt: Attempt }

// A note or book detour can unmount the review. Keep the attempt in this tab
// only while this exact card list and log are current. An edit, sync or restore
// invalidates the snapshot, even if another collection happens to reuse IDs.
const paused = new WeakMap<
  Flashcard[],
  {
    key: unknown
    logs: ReviewLog[]
    dailyNew?: number | null
    session: Session
    left: number
  }
>()

function enter(props: ReviewProps): Session {
  const saved = paused.get(props.cards)
  if (
    saved &&
    saved.key === history.state?.key &&
    saved.logs === props.logs &&
    saved.dailyNew === props.dailyNew &&
    saved.session.pass.practice === !!props.options.practice &&
    Date.now() < tomorrow(saved.left)
  ) {
    const { pass, attempt } = saved.session
    if (attempt.revealed !== undefined) return saved.session
    const away = Math.max(0, Date.now() - saved.left)
    return { pass, attempt: { ...attempt, started: attempt.started + away } }
  }
  return { pass: startPass(props, props.options), attempt: freshAttempt() }
}

export default function Review(props: ReviewProps) {
  const { cards, logs, dailyNew, active, onEdit, onChange, onGrade, onUndo } = props
  const [session, setSession] = useState(() => enter(props))
  const { pass, attempt } = session
  const { options } = pass
  const ending = useRef(false)
  useLayoutEffect(() => {
    const key = history.state?.key
    return () => {
      if (!ending.current) paused.set(cards, { key, logs, dailyNew, session, left: Date.now() })
    }
  }, [cards, logs, dailyNew, session])
  function onClose() {
    ending.current = true
    paused.delete(cards)
    props.onClose()
  }
  function setAttempt(next: Attempt) {
    setSession({ pass, attempt: next })
  }
  const now = useClock()
  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards])
  const completed = pass.history.length
  const card = byId.get(pass.ids[0])
  const previousCard = useRef(card)
  const previousLimit = useRef(dailyNew)
  const total = completed + pass.ids.length
  const last = pass.history.at(-1)
  const previous = last && byId.get(last.before.id)
  const canUndo = previous && (!last.log || last.log.at === previous.schedule?.lastReviewAt)
  const answer = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const reveal = attempt.revealed !== undefined
  const compareNote = useMemo(
    () => reveal && card && earlierAnswer(card, props.notes, props.noteHistory),
    [reveal, card, props.notes, props.noteHistory],
  )
  const edit = () => {
    if (card) {
      if (compareNote) props.onCompare(card)
      else onEdit(reveal ? card : { ...card, withholdCoach: true })
    }
  }
  const comparison = useMemo(() => {
    if (reveal && attempt.typing && card) return compareText(attempt.answer, card.back)
  }, [reveal, attempt.typing, attempt.answer, card?.back])
  const marks = pass.compare ? comparison : undefined
  const intervals = useMemo(() => {
    if (card && attempt.revealed !== undefined && !pass.practice)
      return previewIntervals(card, attempt.revealed)
  }, [card, attempt.revealed, pass.practice])

  useLayoutEffect(() => {
    busy.current = false
    if (stage.current) stage.current.scrollTop = 0
  }, [pass.ids])

  // Settings can open while the learner is still in a review. A lower
  // allowance applies before another introduction. Never add extra cards
  // to a short session or remove an already scheduled step.
  useLayoutEffect(() => {
    const oldLimit = previousLimit.current
    previousLimit.current = dailyNew
    if (dailyNew === oldLimit || pass.practice || options.allDue) return
    let slots = newSlots(introducedToday(logs, Date.now()), dailyNew)
    const ids = pass.ids.filter((id) => {
      const item = byId.get(id)
      if (!item || (!item.schedule && !slots)) return false
      if (!item.schedule) slots--
      return true
    })
    if (ids.length < pass.ids.length) {
      setSession({
        pass: { ...pass, ids },
        attempt: ids[0] === card?.id ? attempt : freshAttempt(attempt.typing),
      })
    }
  }, [dailyNew, pass, logs, byId, card, attempt, options])

  // Changing the question, answer, image or masks starts a different attempt.
  useLayoutEffect(() => {
    const before = previousCard.current
    previousCard.current = card
    if (card && before?.id === card.id && changedPrompt(before, card)) {
      setAttempt(freshAttempt(attempt.typing))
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
  }, [reveal, card?.id, card?.figure, attempt.typing, marks])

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
    const ids = advanceQueue(pass.ids, cards, options, at)
    setSession({
      pass: { ...pass, ids, history: [...pass.history, entry] },
      attempt: freshAttempt(attempt.typing),
    })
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
    // A newly elapsed learning step may have reinserted this ID already.
    const ids = [previous.id, ...pass.ids.filter((id) => id !== previous.id)]
    setSession({
      pass: { ...pass, ids, history: pass.history.slice(0, -1) },
      attempt: changedPrompt(last.before, previous) ? freshAttempt(last.attempt.typing) : last.attempt,
    })
  }

  function flag() {
    if (card) onChange({ ...card, flagged: !card.flagged, updated: Date.now() })
  }

  function toggleTyping() {
    setAttempt({ ...attempt, typing: !attempt.typing })
  }

  function toggleComparison() {
    setSession({ pass: { ...pass, compare: !pass.compare }, attempt })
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
    else if (key === 'e') edit()
    else if (key === 'i' && card.figure)
      stage.current?.querySelector<HTMLButtonElement>('[data-lc-zoom]')?.click()
    else if (key === 't' && !reveal) toggleTyping()
    else if (key === 't' && comparison) toggleComparison()
    else if (reveal && ['1', '2', '3', '4'].includes(key)) finishCard(Number(key) as Grade)
    else return false
    return true
  })

  function restart(settings: ReviewOptions) {
    const next = startPass(props, settings)
    if (settings.practice) {
      // Eligibility can change before activation. Leave the summary and Undo intact.
      if (!next.ids.length) return
      updateVisit({ options: { ...settings, ids: next.ids } })
    }
    setSession({ pass: next, attempt: freshAttempt(attempt.typing) })
  }

  if (!card) {
    const grades = pass.history.flatMap((entry) => (entry.grade ? [entry.grade] : []))
    const distinct = new Set(pass.history.filter((entry) => entry.grade).map((entry) => entry.before.id))
      .size
    const misses = new Set<string>()
    for (const entry of pass.history) {
      if (entry.grade !== 1) continue
      const missed = byId.get(entry.before.id)
      if (missed && canPractice(missed, now)) misses.add(missed.id)
    }
    const skipped = pass.history.length - grades.length
    const batch = pass.practice ? undefined : options.batch
    const upcoming = pass.practice ? [] : reviewScope(cards, options)
    const plan = planDue(
      dueCards(upcoming, now),
      introducedToday(logs, now),
      options.allDue ? null : dailyNew,
    )
    const queue = plan.cards
    const nextSize = batch ? planBatch(queue, batch).cards.length : 0
    const due = upcoming.reduce(
      (min, item) =>
        (batch?.newLimit === 0 || plan.reserve > 0) && !item.schedule
          ? min
          : Math.min(min, nextDue(item)),
      Infinity,
    )
    const ready = batch ? nextSize > 0 : queue.length > 0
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
          <h1>{completed ? title : 'No flashcards left'}</h1>
          <p>
            {distinct} {distinct === 1 ? 'flashcard' : 'flashcards'}{' '}
            {pass.practice ? 'practiced' : 'reviewed'}
            {distinct < grades.length && ' · ' + grades.length + ' attempts'}
            {skipped > 0 && ' · ' + skipped + (pass.practice ? ' skipped' : ' buried until tomorrow')}
          </p>
          {grades.length > 0 && <RatingCounts grades={grades} />}
          {batch && (
            <p role="status">
              {queue.length
                ? queue.length +
                  (queue.length === 1 ? ' flashcard' : ' flashcards') +
                  ' left in this queue.'
                : 'Nothing else is due in this queue.'}
              {queue.length > 0 && !ready && ' Only new flashcards remain.'}
            </p>
          )}
          {pass.practice && <p>Your review schedule is unchanged.</p>}
          {plan.reserve > 0 && (
            <p>
              {plan.reserve} new {plan.reserve === 1 ? 'flashcard' : 'flashcards'} in reserve.
            </p>
          )}
          {!batch && ready && <p>More flashcards are ready to review.</p>}
          {!ready && Number.isFinite(due) && <p>Next review in {intervalLabel(due - now)}.</p>}
          <div className="lc-summary-actions">
            {ready && (
              <button className="btn" onClick={() => restart(options)}>
                {batch
                  ? 'Next ' + nextSize + (nextSize === 1 ? ' flashcard' : ' flashcards')
                  : 'Review now'}
              </button>
            )}
            {misses.size > 0 && (
              <button className="btn" onClick={() => restart({ ids: [...misses], practice: true })}>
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
          : 'Question ' +
            (completed + 1) +
            ' of ' +
            total +
            '. ' +
            card.front +
            (card.figure?.masks.length && card.figure.cue ? '. ' + card.figure.cue : '')}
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
                title="Flag flashcard (F)"
                aria-label="Flag flashcard"
                aria-pressed={!!card.flagged}
                onClick={flag}
              >
                <Flag size={17} fill={card.flagged ? 'currentColor' : 'none'} />
              </button>
              <button
                className="icon-btn"
                title="Edit flashcard (E)"
                aria-label="Edit flashcard"
                onClick={edit}
              >
                <Pencil size={17} />
              </button>
              <button
                className="icon-btn"
                title={pass.practice ? 'Skip flashcard (B)' : 'Bury until tomorrow (B)'}
                aria-label={pass.practice ? 'Skip flashcard' : 'Bury until tomorrow'}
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
                  <div className="lc-response-head">
                    <span className="lc-cue">Your answer</span>
                    {comparison && (
                      <button
                        className="lc-compare"
                        aria-keyshortcuts="T"
                        aria-pressed={pass.compare}
                        onClick={toggleComparison}
                      >
                        Compare text <kbd aria-hidden="true">T</kbd>
                      </button>
                    )}
                  </div>
                  {answerLine(attempt.answer, marks?.typed)}
                </div>
              )}
              <div className="lc-answer-copy">
                <span className="lc-cue">Answer</span>
                {answerLine(card.back, marks?.expected)}
              </div>
              {comparison && (
                <span className="lc-text-status" role="status">
                  {marks &&
                    (marks.firstDifference ? (
                      <>
                        Text differs · Check the meaning
                        <span className="sr-only">
                          . First difference at character {marks.firstDifference}.
                        </span>
                      </>
                    ) : (
                      'Same text'
                    ))}
                </span>
              )}
              {compareNote && (
                <div className="lc-earlier">
                  <span>This flashcard matches an earlier version of the linked note.</span>
                  <button onClick={edit} aria-keyshortcuts="E">
                    Compare note <kbd aria-hidden="true">E</kbd>
                  </button>
                </div>
              )}
              <References {...props} card={card} />
              {!card.figure && (
                <div className="lc-feedback">
                  {attempt.typing && (
                    <RecallCoach attempt={attempt.answer} reference={card.back} prompt={card.front} />
                  )}
                  <PracticeCoach front={card.front} back={card.back} edit={edit} />
                </div>
              )}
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
