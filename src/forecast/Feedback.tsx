import { BookOpen, Layers } from 'lucide-react'
import { noteCard, useWorkspace } from '../context'
import type { Note } from '../types'
import { completedChecks, exclusion, predictions, type Result, type Totals } from './model'
import { elapsed } from './time'
import { Pair } from './Forms'

const title = (word: string) => word[0].toUpperCase() + word.slice(1)
const reasons = {
  late: 'You submitted after 48 hours or more.',
  help: 'You used help to answer.',
  studied: 'You studied this material again.',
  unsure: 'You were unsure about extra study or help.',
}

export function Scores({ totals }: { totals: Totals }) {
  const count = completedChecks(totals)
  if (!count) return null
  const { excluded: x, byPrediction: rows } = totals
  return (
    <details className="check-scores">
      <summary>All checks · {count}</summary>
      <table>
        <caption>Without extra study or help, from 24 to under 48 hours</caption>
        <thead>
          <tr>
            <th scope="col">Prediction</th>
            <th scope="col">Complete</th>
            <th scope="col">Partial</th>
            <th scope="col">Missed</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {predictions.map((key) => {
            const row = rows[key]
            return (
              <tr key={key}>
                <th scope="row">{title(key)}</th>
                <td>{row.complete}</td>
                <td>{row.partial}</td>
                <td>{row.missed}</td>
                <td>{row.complete + row.partial + row.missed}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>
        Separate counts include {x.late} late, {x.studied} after extra study, {x.help} with help, and{' '}
        {x.unsure} unsure about help or study. Late responses count only as late.
      </p>
      <p>
        These are self-grades on questions you chose. Look for patterns over time. A few answers won’t
        tell you how well you can predict recall in general.
      </p>
    </details>
  )
}

export function Feedback({
  result: c,
  totals,
  note,
  done,
  busy,
}: {
  result: Result
  totals: Totals
  note?: Note
  done: () => void
  busy: boolean
}) {
  const { card, openNote } = useWorkspace()
  const reason = exclusion(c)
  return (
    <section className="stack">
      <h2 tabIndex={-1} data-initial-focus>
        Your prediction and recall
      </h2>
      <div className="check-summary">
        <div>
          <span>Prediction</span>
          <strong>{title(c.prediction)}</strong>
        </div>
        <div>
          <span>After {elapsed(c.created, c.submitted)}</span>
          <strong>{title(c.grade)}</strong>
        </div>
      </div>
      <p>
        {reason
          ? reasons[reason] + ' This result is counted separately.'
          : 'Counted as an on-time answer without extra study or help.'}
      </p>
      <p className="check-cue">{c.cue}</p>
      <Pair check={c} />
      <Scores totals={totals} />
      <small className="muted">
        Done clears the saved question and response from this check. Your totals and original note stay.
      </small>
      <div className="modal-actions wrap">
        {note && (
          <>
            <button className="btn" disabled={busy} onClick={() => openNote(note.id)}>
              <BookOpen size={16} />
              View note
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => card({ ...noteCard(note), front: c.cue, back: c.reference })}
            >
              <Layers size={16} />
              Create flashcard
            </button>
          </>
        )}
        <button className="btn primary" disabled={busy} onClick={done}>
          Done
        </button>
      </div>
    </section>
  )
}
