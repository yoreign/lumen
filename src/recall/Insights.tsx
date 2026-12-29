import { useMemo } from 'react'
import { ArrowRight, History, CalendarDays } from 'lucide-react'
import { useWorkspace } from '../context'
import { RatingCounts } from './shared'
import { forecast, type RecentReviews } from './statistics'
import type { Flashcard } from './types'

function Week({ data }: { data: RecentReviews['past'] }) {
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
  history: RecentReviews
  now: number
  showMisses: (filter: 'Missed today' | 'Repeated misses') => void
}

export default function Insights({ cards, history, now, showMisses }: InsightsProps) {
  const { show } = useWorkspace()
  const start = new Date(now).setHours(0, 0, 0, 0)
  const future = useMemo(() => forecast(cards, start), [cards, start])
  const { past, today: recent, missedToday, repeated } = history
  const repeatedCount = cards.filter((card) => repeated.has(card.id)).length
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
            {cards.some((card) => missedToday.has(card.id)) && (
              <button className="inline-action" onClick={() => showMisses('Missed today')}>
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
        {repeatedCount > 0 && (
          <button className="inline-action" onClick={() => showMisses('Repeated misses')}>
            See {repeatedCount} {repeatedCount === 1 ? 'card' : 'cards'} missed at least twice{' '}
            <ArrowRight size={15} />
          </button>
        )}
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
