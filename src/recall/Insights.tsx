import { useMemo } from 'react'
import { ArrowRight, History, CalendarDays, Clock3, ChevronDown } from 'lucide-react'
import { useWorkspace } from '../context'
import { RatingCounts } from './shared'
import { forecast, type RecentReviews } from './statistics'
import type { Flashcard } from './types'
import type { RecallByDelay } from './delays'
import './insights.css'

function Week({ data }: { data: RecentReviews['past'] }) {
  const max = Math.max(1, ...data.map((bar) => bar.count))
  return (
    <div className="lc-week">
      {data.map(({ day, name, count }) => (
        <div key={day} title={new Date(day).toLocaleDateString() + ' · ' + count}>
          <strong title={count.toLocaleString()}>
            {count >= 10_000 ? (
              <>
                <span aria-hidden="true">
                  {count.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 0 })}
                </span>
                <span className="sr-only">{count.toLocaleString()}</span>
              </>
            ) : (
              count.toLocaleString()
            )}
          </strong>
          <div className="lc-column">
            <i style={{ height: (count / max) * 100 + '%' }} />
          </div>
          <span>{name}</span>
        </div>
      ))}
    </div>
  )
}

function DelayBar({ label, bucket }: { label: string; bucket: RecallByDelay['delayed'] }) {
  const { attempts, recalled } = bucket
  const missed = attempts - recalled
  return (
    <li className="lc-gap-row">
      <div>
        <strong>{label}</strong>
        {attempts > 0 ? (
          <span className="lc-gap-totals">
            <span>
              <b>
                {recalled.toLocaleString()} of {attempts.toLocaleString()}
              </b>{' '}
              recalled
            </span>{' '}
            <span>{missed.toLocaleString()} Again</span>
          </span>
        ) : (
          <span>No repeats yet</span>
        )}
      </div>
      <div className="lc-gap-track" aria-hidden="true">
        {recalled > 0 && <i style={{ width: (100 * recalled) / attempts + '%' }} />}
        {missed > 0 && <i className="lc-gap-miss" style={{ width: (100 * missed) / attempts + '%' }} />}
      </div>
    </li>
  )
}

interface InsightsProps {
  cards: Flashcard[]
  history: RecentReviews
  delays: RecallByDelay
  now: number
  showMisses: (filter: 'Missed today' | 'Repeated misses' | 'Delayed misses') => void
}

function DelayedRecall({
  cards,
  delays,
  showMisses,
}: Pick<InsightsProps, 'cards' | 'delays' | 'showMisses'>) {
  const { delayed, sooner, distinct, misses } = delays
  const available = useMemo(() => cards.filter((card) => misses.has(card.id)).length, [cards, misses])
  return (
    <section className="panel lc-delay" aria-labelledby="lc-delay-title">
      <div className="lc-gap-copy">
        <div className="eyebrow">
          <Clock3 size={14} /> Last 30 days · All decks
        </div>
        <h2 id="lc-delay-title">Recall by delay</h2>
        <p>
          {distinct ? (
            <>
              {distinct.toLocaleString()} {distinct === 1 ? 'flashcard came' : 'flashcards came'} back at
              least 24 hours after the previous grade.
            </>
          ) : (
            'The first grade starts the clock. Look here when a flashcard returns at least 24 hours later.'
          )}
        </p>
        {available > 0 ? (
          <button className="btn" data-lc-entry onClick={() => showMisses('Delayed misses')}>
            See {available.toLocaleString()} missed {available === 1 ? 'flashcard' : 'flashcards'} · 24h+
            <ArrowRight size={15} />
          </button>
        ) : (
          misses.size > 0 && <p>These missed flashcards are no longer in the library.</p>
        )}
      </div>
      <ul className="lc-gap-chart" aria-label="Scheduled repeats by time since the previous grade">
        <DelayBar label="24 hours or more" bucket={delayed} />
        <DelayBar label="Under 24 hours" bucket={sooner} />
      </ul>
      <details className="lc-gap-info">
        <summary>
          <span>Self-grades only. Practice isn’t logged.</span>
          <span>
            How to read this <ChevronDown size={14} />
          </span>
        </summary>
        <p>
          Gaps run between scheduled grades of the same flashcard. First grades have no gap. Hard, Good
          and Easy count as recalled. Again counts as a miss.
        </p>
        <p>
          Every repeat counts, including grades on deleted flashcards. Different questions or extra
          practice can affect the results. These counts can’t predict future recall or tell you which gap
          works best.
        </p>
      </details>
    </section>
  )
}

export default function Insights({ cards, history, delays, now, showMisses }: InsightsProps) {
  const { show } = useWorkspace()
  const start = new Date(now).setHours(0, 0, 0, 0)
  const future = useMemo(() => forecast(cards, start), [cards, start])
  const { past, today: recent, missedToday, repeated } = history
  const repeatedCount = useMemo(
    () => cards.filter((card) => repeated.has(card.id)).length,
    [cards, repeated],
  )
  const distinct = useMemo(() => new Set(recent.map((log) => log.cardId)).size, [recent])

  return (
    <div className="lc-insights">
      <DelayedRecall cards={cards} delays={delays} showMisses={showMisses} />
      <section className="panel lc-today">
        <h2>Today’s reviews</h2>
        {recent.length ? (
          <>
            <p>
              {recent.length.toLocaleString()} {recent.length === 1 ? 'attempt' : 'attempts'} across{' '}
              {distinct.toLocaleString()} distinct {distinct === 1 ? 'flashcard' : 'flashcards'}.
            </p>
            <RatingCounts grades={recent.map((log) => log.grade)} />
            {cards.some((card) => missedToday.has(card.id)) && (
              <button className="inline-action" data-lc-entry onClick={() => showMisses('Missed today')}>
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
          <button className="inline-action" data-lc-entry onClick={() => showMisses('Repeated misses')}>
            See {repeatedCount.toLocaleString()} {repeatedCount === 1 ? 'flashcard' : 'flashcards'}{' '}
            missed at least twice <ArrowRight size={15} />
          </button>
        )}
      </section>
      <section className="panel lc-forecast">
        <h2>
          <CalendarDays size={18} />
          Coming up
        </h2>
        <p>Next due dates by day. Overdue flashcards appear today.</p>
        <Week data={future} />
      </section>
      <section className="panel lc-method">
        <h2>How scheduling works</h2>
        <p>
          FSRS uses each flashcard’s history and your ratings to plan the next review. The target is 90%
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
