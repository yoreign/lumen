import { useState, type ReactNode, type Ref } from 'react'
import { ArrowRight, X } from 'lucide-react'
import { planBatch } from './scheduler'
import type { Flashcard, ReviewBatch } from './types'

interface ShortReviewProps {
  formRef: Ref<HTMLFormElement>
  due: Flashcard[]
  /** In Cards, the existing deck and status pickers already constrain the queue. */
  deckPicker?: ReactNode
  onStart: (batch: ReviewBatch) => void
  onClose: () => void
}

export default function ShortReview({ formRef, due, deckPicker, onStart, onClose }: ShortReviewProps) {
  const [limit, setLimit] = useState<ReviewBatch['limit']>(5)
  const [cap, setCap] = useState<number>()
  const newLimit = Math.min(limit, cap ?? limit)
  const { cards, reviews, newCards } = planBatch(due, { limit, newLimit })
  const remaining = due.length - cards.length

  return (
    <form
      ref={formRef}
      id="lc-short-review"
      aria-label="Short review"
      className="lc-short panel"
      onSubmit={(event) => {
        event.preventDefault()
        if (cards.length) onStart({ limit, newLimit })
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
          <legend>Card limit</legend>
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
          New card limit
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
      <div className="between lc-short-plan">
        <p role="status" aria-atomic="true">
          {cards.length ? (
            <>
              <strong>
                {reviews} {reviews === 1 ? 'review' : 'reviews'} · {newCards} new
              </strong>{' '}
              <span>{remaining ? remaining + ' more ready' : 'All due cards'}</span>
            </>
          ) : due.length ? (
            'No reviews due. ' +
            due.length +
            (due.length === 1 ? ' new card is ready.' : ' new cards are ready.')
          ) : (
            'No cards are due in this selection.'
          )}
        </p>
        <button className="btn primary" disabled={!cards.length} type="submit">
          {cards.length
            ? 'Start ' + cards.length + (cards.length === 1 ? ' card' : ' cards')
            : 'Start review'}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  )
}
