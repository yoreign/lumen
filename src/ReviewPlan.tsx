import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, Clock3, Layers } from 'lucide-react'
import { useWorkspace } from './context'
import { DEFAULT_DAILY_NEW } from './recall/daily'
import { laterToday, minutes, shortTime } from './planning'
import { modifierKey } from './utils'
import './plan.css'

const presets = [0, 5, 10, 20, null]

export function PlanSetting() {
  const { data, show } = useWorkspace()
  const limit = data.dailyNew === undefined ? DEFAULT_DAILY_NEW : data.dailyNew
  return (
    <button className="inline-action" onClick={() => show({ kind: 'plan' })}>
      <CalendarDays size={17} /> Daily review plan
      <span className="muted">· {limit === null ? 'All new flashcards' : limit + ' new per day'}</span>
    </button>
  )
}

export function ReviewPlan() {
  const { data, plan, now, show, store, toast } = useWorkspace()
  const [error, setError] = useState('')
  const busy = store.snapshot().status === 'restoring'
  const live = useRef(true)
  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
    }
  }, [])
  const initial = data.dailyNew === undefined ? DEFAULT_DAILY_NEW : data.dailyNew
  const [value, setValue] = useState(initial === null ? 'all' : String(initial))
  const cap = value === 'all' ? null : Number(value)
  const valid = cap === null || (/^\d{1,3}$/.test(value) && cap >= 0 && cap <= 999)
  const max = plan.newCards + plan.reserve
  const available = valid
    ? Math.min(max, cap === null ? Infinity : Math.max(0, cap - plan.introduced))
    : plan.newCards
  const total = plan.reviews + available
  const reserve = max - available
  const upcoming = useMemo(() => laterToday(data.cards, now), [data.cards, now])
  const started = plan.introduced
  async function save() {
    if (!valid || busy) return
    if (cap !== initial) {
      setError('')
      // Keep the old queue and daily allowance visible until commit. A
      // reload following the new count must never reinstate the old limit.
      const result = await store.restore(data, { ...data, dailyNew: cap }, {})
      if (!live.current) return
      if (result === 'changed')
        return setError('The library changed or is still saving. Finish other edits and try again.')
      if (result === 'failed')
        return setError(
          'Couldn’t save your daily plan. Your previous limit still applies. Check storage and try again.',
        )
      toast('Daily review plan saved')
    }
    show(null)
  }
  return (
    <form
      className="review-plan stack"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <div className="eyebrow">
        <CalendarDays size={16} /> Desk · Daily review
      </div>
      <h2>Set your pace</h2>
      <div className="plan-stats" aria-live="polite">
        <div className="plan-today">
          <div className="row">
            <Layers size={20} />
            <strong>{total.toLocaleString()} ready now</strong>
          </div>
          <p>
            {plan.reviews.toLocaleString()} scheduled · {available.toLocaleString()} new
            {total ? ' · About ' + minutes(total) : ''}
          </p>
        </div>
        <div className="plan-next">
          <div className="row">
            <Clock3 size={17} />
            <strong>
              {upcoming.count
                ? upcoming.count.toLocaleString() + ' due later today'
                : 'No later reviews today'}
            </strong>
          </div>
          <p>
            {upcoming.count
              ? 'Next at ' + shortTime(upcoming.first)
              : 'Upcoming steps appear after grading.'}
          </p>
        </div>
      </div>
      <div className="stack plan-control">
        <h3>New flashcards per day</h3>
        <p>
          Choose how many unseen flashcards to introduce across all decks. Every scheduled review stays
          in the queue.
        </p>
        <div role="group" aria-label="Suggested daily limits" className="plan-presets">
          {presets.map((p) => (
            <button
              type="button"
              disabled={busy}
              key={String(p)}
              aria-pressed={p === cap && valid}
              onClick={() => setValue(p === null ? 'all' : String(p))}
            >
              {p === null ? 'All' : p === 0 ? 'Pause' : p}
            </button>
          ))}
        </div>
        <label className="between">
          Custom limit
          <input
            aria-label="Custom limit"
            disabled={busy}
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            step={1}
            value={cap === null ? '' : value}
            placeholder={cap === null ? 'All' : '0–999'}
            aria-invalid={!valid}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {!valid && (
          <p role="alert" className="danger-text">
            Choose a whole number from 0 to 999, or choose All.
          </p>
        )}
      </div>
      <div className="plan-info">
        <strong aria-live="polite">
          {started.toLocaleString()} introduced today · {reserve.toLocaleString()} in reserve
        </strong>
        <p>
          New slots open at local midnight. Use All due in Flashcards to go beyond this plan. Practice
          never changes your schedule.
        </p>
      </div>
      {error && (
        <p role="alert" className="danger-text">
          {error}
        </p>
      )}
      <footer className="modal-actions wrap">
        <button className="btn" type="button" disabled={busy} onClick={() => show(null)}>
          Cancel
        </button>
        <button className="btn primary" type="submit" disabled={!valid || busy}>
          {busy ? (
            <span role="status">Saving plan…</span>
          ) : (
            <>
              <Check size={16} /> Save plan <kbd aria-hidden="true">{modifierKey} ↵</kbd>
            </>
          )}
        </button>
      </footer>
    </form>
  )
}
