import { useState } from 'react'
import { LockKeyhole, Sunrise } from 'lucide-react'
import { modifierKey, uid } from '../utils'
import type { Note } from '../types'
import {
  lateAt,
  maxText,
  predictions,
  grades,
  exposures,
  type CheckInput,
  type Answering,
  type Grading,
  type Grade,
  type Prediction,
  type Exposure,
} from './model'
import { when } from './time'

const labels = {
  unlikely: 'Unlikely',
  unsure: 'Unsure',
  likely: 'Likely',
  missed: 'Missed',
  partial: 'Partial',
  complete: 'Complete',
  none: 'No extra study or help',
  studied: 'Studied it again',
  help: 'Used help to answer',
}
function Choices<T extends keyof typeof labels>({
  name,
  title,
  options,
  value,
  change,
  disabled,
}: {
  name: string
  title: string
  options: readonly T[]
  value?: T
  change: (v: T) => void
  disabled: boolean
}) {
  return (
    <fieldset className={'check-choices check-' + name} disabled={disabled}>
      <legend>{title}</legend>
      <div>
        {options.map((k) => (
          <label key={k}>
            <input type="radio" name={name} checked={k === value} onChange={() => change(k)} />
            {labels[k]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Action({ disabled, title }: { disabled: boolean; title: string }) {
  return (
    <button className="btn primary" type="submit" disabled={disabled}>
      {title} <kbd>{modifierKey} + Enter</kbd>
    </button>
  )
}

export function Configure({
  note,
  back,
  busy,
  onStart,
}: {
  note: Note
  back: () => void
  busy: boolean
  onStart: (check: CheckInput) => void
}) {
  const prompt = note.question?.trim() ?? ''
  const answer = note.body.trim() || note.source?.quote.trim() || ''
  const initial = answer.length <= maxText ? answer : ''
  const [cue, setCue] = useState(prompt)
  const [reference, setReference] = useState(initial)
  const [prediction, select] = useState<Prediction>()
  const dirty = cue !== prompt || reference !== initial || !!prediction
  const valid =
    !!cue.trim() &&
    !!reference.trim() &&
    !!prediction &&
    cue.trim().length <= maxText &&
    reference.trim().length <= maxText
  return (
    <form
      className="stack"
      data-unsaved={dirty}
      onSubmit={(e) => {
        e.preventDefault()
        if (prediction && valid && !busy)
          onStart({ id: uid(), noteId: note.id, cue, reference, prediction })
      }}
    >
      <header className="stack">
        <h2>What will you remember?</h2>
        <p>
          Pick one point from <strong>{note.title}</strong>. Your edits here won’t change the note.
        </p>
      </header>
      <label className="check-field">
        <span>Question</span>
        <textarea
          data-initial-focus
          rows={2}
          placeholder="Ask a question that works without the note"
          value={cue}
          onChange={(e) => setCue(e.target.value)}
          disabled={busy}
        />
        {cue.trim().length > maxText && (
          <small role="alert">Shorten the question to {maxText} characters.</small>
        )}
      </label>
      <label className="check-field">
        <span>Reference answer</span>
        <textarea
          rows={3}
          placeholder="Describe the key point you’ll check for"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          disabled={busy}
        />
        {answer.length > maxText && !reference.trim() && (
          <small>Your note is long. Write just the point to remember.</small>
        )}
        {reference.trim().length > maxText && (
          <small role="alert">Shorten the answer to {maxText} characters.</small>
        )}
      </label>
      <Choices
        name="prediction"
        title="Can you answer without help after 24 hours?"
        options={predictions}
        value={prediction}
        change={select}
        disabled={busy}
      />
      <small className="muted">
        Desk will remind you in 24 hours. Try to answer within the following day. Your review schedule
        stays the same.
      </small>
      <div className="modal-actions wrap">
        {!dirty && (
          <button type="button" className="inline-action" onClick={back}>
            Choose a note
          </button>
        )}
        <Action title="Save prediction" disabled={busy || !valid} />
      </div>
    </form>
  )
}

export function Answer({
  check,
  time,
  busy,
  enter,
}: {
  check: Answering
  time: number
  busy: boolean
  enter: (text: string | null) => void
}) {
  const [answer, setAnswer] = useState('')
  const word = answer.trim()
  const valid = !!word && word.length <= maxText && !busy && time >= check.opened
  return (
    <form
      className="stack"
      data-unsaved={!!word}
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) enter(word)
      }}
    >
      <h2 className="check-prompt">{check.cue}</h2>
      <label className="check-field">
        <span>Answer from memory</span>
        <textarea
          data-initial-focus
          rows={5}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          disabled={busy}
          autoComplete="off"
          placeholder="Explain the key point in your own words."
        />
        {word.length > maxText && (
          <small role="alert">Shorten your answer to {maxText} characters.</small>
        )}
      </label>
      <small className="muted">
        {time >= lateAt(check)
          ? 'Your answer will be marked late. You’ll still see the reference.'
          : 'For an on-time result, submit before ' + when(lateAt(check)) + '.'}{' '}
        Your first answer is final.
      </small>
      <div className="modal-actions wrap">
        {!word && (
          <button
            type="button"
            className="btn"
            disabled={busy || time < check.opened}
            onClick={() => enter(null)}
          >
            I don’t recall
          </button>
        )}
        <Action title="Check answer" disabled={!valid} />
      </div>
    </form>
  )
}

export function Pair({ check: c }: { check: Grading | import('./model').Result }) {
  return (
    <div className="check-pair stack">
      <section>
        <h3>
          <LockKeyhole size={13} /> Your answer
        </h3>
        <p>{c.response || 'I don’t recall'}</p>
      </section>
      <section>
        <h3>
          <Sunrise size={15} /> Reference answer
        </h3>
        <p>{c.reference}</p>
      </section>
    </div>
  )
}

export function Evaluate({
  check: c,
  busy,
  save,
}: {
  check: Grading
  busy: boolean
  save: (grade: Grade, exposure: Exposure) => void
}) {
  const [grade, mark] = useState<Grade | undefined>(c.response ? undefined : 'missed')
  const [exposure, report] = useState<Exposure>()
  return (
    <form
      className="stack"
      data-unsaved={!!exposure || (!!c.response && !!grade)}
      onSubmit={(e) => {
        e.preventDefault()
        if (grade && exposure && !busy) save(grade, exposure)
      }}
    >
      <h2 tabIndex={-1} data-initial-focus>
        How close were you?
      </h2>
      <p className="check-cue">{c.cue}</p>
      <Pair check={c} />
      {c.response ? (
        <>
          <Choices
            name="grade"
            title="Did you recall the key point?"
            options={grades}
            value={grade}
            change={mark}
            disabled={busy}
          />
          <small className="muted">
            Use Complete for the full idea in any wording. Use Partial for a gap, Missed for a wrong
            answer.
          </small>
        </>
      ) : (
        <p>You chose “I don’t recall”, so this will count as missed.</p>
      )}
      <Choices
        name="exposure"
        title="Since making your prediction…"
        options={exposures}
        value={exposure}
        change={report}
        disabled={busy}
      />
      <div className="modal-actions wrap">
        <Action title="See prediction" disabled={busy || !grade || !exposure} />
      </div>
    </form>
  )
}
