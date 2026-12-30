import { useState, type ReactNode, type Ref } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { planBatch } from './scheduler'
import { planDue } from './daily'
import type { Flashcard, ReviewBatch } from './types'

interface ShortReviewProps {
  formRef: Ref<HTMLFormElement>
  due: Flashcard[]
  introduced: number
  dailyNew: number | null
  /** In Cards, the existing deck and status pickers already constrain the queue. */
  deckPicker?: ReactNode
  onStart: (batch: ReviewBatch, includeReserve: boolean) => void
  onClose: () => void
}

export default function ShortReview({
  formRef,
  due,
  deckPicker,
  onStart,
  onClose,
  introduced,
  dailyNew,
}: ShortReviewProps) {
  const [limit, setLimit] = useState<ReviewBatch['limit']>(5)
  const [cap, setCap] = useState<number>()
  const [extra, setExtra] = useState(false)
  const plan = planDue(due, introduced, dailyNew)
  const includeReserve = extra && plan.reserve > 0
  const queue = includeReserve ? due : plan.cards
  const newLimit = Math.min(limit, cap ?? limit)
  const { cards, reviews, newCards } = planBatch(queue, { limit, newLimit })
  const remaining = queue.length - cards.length

  return (
    <form
      ref={formRef}
      id="lc-short-review"
      aria-label="Short review"
      className="lc-short panel"
      onSubmit={(event) => {
        event.preventDefault()
        if (cards.length) onStart({ limit, newLimit }, includeReserve)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <header className="between">
        <h2>Short review</h2>
        <button className="icon-btn" type="button" aria-label="Close short review" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <div className="lc-short-options">
        <fieldset>
          <legend>Flashcard limit</legend>
          <div>
            {([5, 10, 20] as const).map((size) => (
              <label key={size}>
                <input
                  className="sr-only"
                  type="radio"
                  name="limit"
                  value={size}
                  autoFocus={size === 5}
                  checked={size === limit}
                  onChange={() => setLimit(size)}
                />
                <span>{size}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          New flashcard limit
          <select value={newLimit} onChange={(event) => setCap(Number(event.target.value))}>
            <option value={0}>None</option>
            {Array.from({ length: limit }, (_, index) => (
              <option value={index + 1} key={index}>
                Up to {index + 1}
              </option>
            ))}
          </select>
        </label>
        {deckPicker && <label className="lc-short-deck">Deck {deckPicker}</label>}
      </div>
      {plan.reserve > 0 && (
        <label className="lc-short-extra">
          <input type="checkbox" checked={extra} onChange={(event) => setExtra(event.target.checked)} />
          Include new flashcards beyond today's limit ({plan.reserve} in reserve)
        </label>
      )}
      <div className="between lc-short-plan">
        <p role="status" aria-atomic="true">
          {cards.length ? (
            <>
              <strong>
                {reviews} {reviews === 1 ? 'review' : 'reviews'} · {newCards} new
              </strong>{' '}
              <span>
                {remaining
                  ? remaining + ' more ready'
                  : !includeReserve && plan.reserve
                    ? 'All in plan'
                    : 'All due flashcards'}
              </span>
            </>
          ) : queue.length ? (
            'No reviews due. ' +
            queue.length +
            (queue.length === 1 ? ' new flashcard is ready.' : ' new flashcards are ready.')
          ) : plan.reserve ? (
            'Nothing else in today’s plan.'
          ) : (
            'No flashcards are due in this selection.'
          )}
        </p>
        <button className="btn primary" disabled={!cards.length} type="submit">
          {cards.length
            ? 'Start ' + cards.length + (cards.length === 1 ? ' flashcard' : ' flashcards')
            : 'Start review'}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  )
}
