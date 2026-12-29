import { useMemo } from 'react'
import { ArrowRight, History, CalendarDays } from 'lucide-react'
import { useWorkspace } from '../context'
import { RatingCounts } from './shared'
import { nextDue } from './scheduler'
import type { Flashcard, ReviewLog } from './types'

function bars(start: number, offset: number) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start)
    day.setDate(day.getDate() + index + offset)
    return {
      day: day.getTime(),
      name: day.toLocaleDateString(undefined, { weekday: 'short' }),
      count: 0,
    }
  })
}

/** Use local calendar boundaries even over a daylight-saving transition. */
function add(buckets: ReturnType<typeof bars>, time: number) {
  const day = new Date(time).setHours(0, 0, 0, 0)
  const bucket = buckets.find((item) => item.day === day)
  if (bucket) bucket.count++
}

function Week({ data }: { data: ReturnType<typeof bars> }) {
  const max = Math.max(1, ...data.map((bar) => bar.count))
  return (
    <div className="lc-week">
      {data.map(({ day, name, count }) => (
        <div key={day} title={new Date(day).toLocaleDateString() + ' · ' + count}>
          <strong>{count.toLocaleString()}</strong>
          <div className="lc-column">
            <i style={{ height: (count / max) * 100 + '%' }} />
          </div>
          <span>{name}</span>
        </div>
      ))}
    </div>
  )
}

interface InsightsProps {
  cards: Flashcard[]
  logs: ReviewLog[]
  now: number
  showMisses: () => void
}

export default function Insights({ cards, logs, now, showMisses }: InsightsProps) {
  const { show } = useWorkspace()
  const start = new Date(now).setHours(0, 0, 0, 0)
  const { past, future, recent } = useMemo(() => {
    const past = bars(start, -6)
    const future = bars(start, 0)
    const recent = logs.filter((log) => log.at >= start)
    for (const log of logs) {
      if (log.at >= past[0].day) add(past, log.at)
    }
    for (const card of cards) {
      if (!card.suspended) add(future, Math.max(start, nextDue(card)))
    }
    return { past, future, recent }
  }, [cards, logs, start])

  const distinct = new Set(recent.map((log) => log.cardId)).size

  return (
    <div className="lc-insights">
      <section className="panel lc-today">
        <h2>Today’s reviews</h2>
        {recent.length ? (
          <>
            <p>
              {recent.length} {recent.length === 1 ? 'attempt' : 'attempts'} across {distinct} distinct{' '}
              {distinct === 1 ? 'card' : 'cards'}.
            </p>
            <RatingCounts grades={recent.map((log) => log.grade)} />
            {recent.some((log) => log.grade === 1 && cards.some((card) => card.id === log.cardId)) && (
              <button className="inline-action" onClick={showMisses}>
                See today’s misses <ArrowRight size={15} />
              </button>
            )}
          </>
        ) : (
          <p>
            Your first scheduled review today will appear here. Practice doesn’t change these counts.
          </p>
        )}
      </section>
      <section className="panel">
        <h2>
          <History size={18} />
          Last 7 days
        </h2>
        <p>Scheduled review attempts, including today.</p>
        <Week data={past} />
      </section>
      <section className="panel lc-forecast">
        <h2>
          <CalendarDays size={18} />
          Coming up
        </h2>
        <p>Next due dates by day. Overdue cards appear today.</p>
        <Week data={future} />
      </section>
      <section className="panel lc-method">
        <h2>How scheduling works</h2>
        <p>
          FSRS uses each card’s history and your ratings to plan the next review. The target is 90%
          recall, an estimate that guides spacing.
        </p>
        <p>
          Choose <b>Again</b> if you missed a key detail. Reserve <b>Hard</b> for a correct answer that
          took effort. Try rewriting prompts you keep missing.
        </p>
        <button className="inline-action" onClick={() => show({ kind: 'science' })}>
          Learning science and references <ArrowRight size={15} />
        </button>
      </section>
    </div>
  )
}
