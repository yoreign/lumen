import { trial } from '../edition'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Sunrise } from 'lucide-react'
import { byDate, useWorkspace } from '../context'
import { NoteSelect } from '../NoteSelect'
import type { Note } from '../types'
import { Answer, Configure, Evaluate } from './Forms'
import { Feedback, Scores } from './Feedback'
import {
  canOpen,
  clear,
  completedChecks,
  grade,
  lateAt,
  open,
  opensAt,
  start,
  submit,
  type Forecast,
  type Waiting,
} from './model'
import { useCheckTime, when } from './time'
import './forecast.css'

function Choose({ pick }: { pick: (id: string) => void }) {
  const { data, edit } = useWorkspace()
  const notes = useMemo(() => data.notes.slice().sort(byDate), [data.notes])
  const [id, choose] = useState(notes.find((n) => n.question)?.id ?? notes[0]?.id)
  const note = notes.find((n) => n.id === id)
  return (
    <div className="stack">
      <h2 tabIndex={-1} data-initial-focus>
        Check one idea tomorrow
      </h2>
      <p>
        Predict what you’ll remember. After 24 hours, answer from memory and compare with a saved
        reference. Only one question is active at a time.
      </p>
      {note ? (
        <>
          <NoteSelect label="Note for one-day check" items={notes} value={note} choose={choose} />
          {note.question && <p className="check-cue">{note.question}</p>}
          <div className="modal-actions">
            <button className="btn primary" onClick={() => pick(note.id)}>
              Set question <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <div className="modal-actions">
          <button className="btn primary" onClick={() => edit()}>
            Make your first note
          </button>
        </div>
      )}
    </div>
  )
}

function Wait({
  check: c,
  time,
  busy,
  begin,
}: {
  check: Waiting
  time: number
  busy: boolean
  begin: () => void
}) {
  const { show } = useWorkspace()
  const ready = canOpen(c, time)
  return (
    <section className="stack">
      <h2 tabIndex={-1} data-initial-focus>
        {ready ? 'Ready to try?' : 'Prediction saved'}
      </h2>
      <div className={'check-sky' + (ready ? ' available' : '')}>
        <strong>{ready ? 'Opened' : 'Opens'}</strong>
        <time dateTime={new Date(opensAt(c)).toISOString()}>{when(opensAt(c))}</time>
      </div>
      <p>
        {ready
          ? 'Before opening the question, put your notes aside.'
          : trial
            ? 'Before closing, export a backup and restore it in the portable edition. Press Q on Desk after 24 hours to try your question.'
            : 'Your question will appear here after a full day. Press Q on Desk to return.'}
      </p>
      <p className="muted">
        {time >= lateAt(c)
          ? 'The scoring window has passed. You can still try it and see your answer counted separately.'
          : 'To count as on time, submit your answer before ' +
            when(lateAt(c)) +
            '. Extra study or help is recorded separately.'}
      </p>
      <div className="modal-actions wrap">
        {ready ? (
          <button className="btn primary" data-initial-focus disabled={busy} onClick={begin}>
            Show question <ArrowRight size={16} />
          </button>
        ) : (
          <button className="btn primary" disabled={busy} onClick={() => show(null)}>
            Close check
          </button>
        )}
      </div>
    </section>
  )
}

export default function ForecastDialog({ noteId }: { noteId?: string }) {
  const { data, store, show, now, toast } = useWorkspace()
  const [chosen, pick] = useState(noteId)
  const [error, setError] = useState('')
  const busy = store.snapshot().status === 'restoring'
  const current = data.forecast
  const c = current?.active
  const time = useCheckTime(c, now)
  const note = useMemo<Note | undefined>(
    () => data.notes.find((n) => n.id === (c?.noteId ?? chosen)),
    [data.notes, c?.noteId, chosen],
  )
  const step = c?.phase ?? (note ? 'configure' : 'choose')
  const live = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const stamp = c?.phase === 'answering' ? c.opened : c?.phase === 'grading' ? c.submitted : 0
  const rollback = time < stamp

  useLayoutEffect(() => {
    live.current = true
    const before = (e: BeforeUnloadEvent) => {
      if (panel.current?.querySelector('[data-unsaved=true]')) e.preventDefault()
    }
    window.addEventListener('beforeunload', before)
    return () => {
      live.current = false
      window.removeEventListener('beforeunload', before)
    }
  }, [])
  useLayoutEffect(() => {
    const root = panel.current
    const modal = root?.closest('dialog')
    if (modal) modal.scrollTop = 0
    root?.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
  }, [step])

  async function commit(next: Forecast | undefined, message?: string) {
    if (busy || store.snapshot().status === 'restoring') return
    if (next === current) return setError('Check the device clock and your input, then try again.')
    setError('')
    // Recheck the exact revision inside the same transaction as the stage
    // change. Neither feedback nor counts come from an optimistic write.
    const result = await store.restore(data, { ...data, forecast: next }, {})
    if (!live.current) return
    if (result === 'changed')
      return setError(
        'The library changed. Keep a copy of any unsaved text and reopen the check from Desk.',
      )
    if (result === 'failed')
      return setError(
        'Couldn’t save this step. Check your storage and try again. Your last saved step is unchanged.',
      )
    if (message) {
      show(null)
      toast(message)
    }
  }
  function end() {
    if (!current || !c) return
    const next = clear(current, c.id)
    void commit(
      completedChecks(next.totals) ? next : undefined,
      c.phase === 'result' ? 'Check complete · Scores saved' : 'Check discarded',
    )
  }
  function body() {
    if (!c || !current)
      return note ? (
        <Configure
          note={note}
          busy={busy}
          back={() => pick(undefined)}
          onStart={(input) => void commit(start(current, input, Date.now()))}
        />
      ) : (
        <Choose pick={pick} />
      )
    switch (c.phase) {
      case 'waiting':
        return (
          <Wait
            check={c}
            time={time}
            busy={busy}
            begin={() => void commit(open(current, c.id, Date.now()))}
          />
        )
      case 'answering':
        return (
          <Answer
            check={c}
            time={time}
            busy={busy}
            enter={(text) => void commit(submit(current, c.id, text, Date.now()))}
          />
        )
      case 'grading':
        return (
          <Evaluate
            check={c}
            busy={busy || rollback}
            save={(score, exposure) => void commit(grade(current, c.id, score, exposure, Date.now()))}
          />
        )
      case 'result':
        return <Feedback result={c} totals={current.totals} note={note} busy={busy} done={end} />
    }
  }
  const unfinished = c && c.phase !== 'result'
  const choosing = step === 'choose'
  return (
    <div className="forecast stack" ref={panel}>
      <div className="eyebrow">
        <Sunrise size={18} />
        One-day check
      </div>
      <div key={step}>{body()}</div>
      {busy && <small role="status">Saving…</small>}
      {(error || rollback) && (
        <p role="alert">
          {error || 'The device clock moved back. Restore the correct time to continue.'}
        </p>
      )}
      {choosing && current && <Scores totals={current.totals} />}
      {(unfinished || (choosing && current && !!completedChecks(current.totals))) && (
        <details className="check-forget">
          <summary>{unfinished ? 'Discard this check' : 'Clear all scores'}</summary>
          <p>
            {unfinished
              ? 'Remove this question and any response. It won’t count as a miss. Your past scores stay.'
              : 'Remove all one-day check totals from this library. Your notes and cards will stay.'}
          </p>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => (unfinished ? end() : void commit(undefined, 'One-day check scores cleared'))}
          >
            {unfinished ? 'Confirm discard' : 'Confirm clear scores'}
          </button>
        </details>
      )}
    </div>
  )
}
